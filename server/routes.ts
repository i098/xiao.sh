// Platform-neutral request handler for the browser product: the HTML shell, the /api/*
// data endpoints and the SEO files. Shared by the Bun server (server/web.ts) and the
// Cloudflare Worker (server/worker.ts); /app.js, /og.png and the favicon are served by each host.
import { seoHead, seoBody, robotsTxt, sitemapXml, SEO_CSS, HOME_TITLE, PROFILE_PATH, PROFILE_TITLE } from "./seo";
import { getSpotify } from "@/lib/spotify";
import { getPreviewUrl } from "@/lib/preview";
import { getLinkedInSnapshot } from "@/lib/linkedin";
import { recordVisit } from "@/lib/visits";
import { capture } from "@/lib/analytics";
import { ask, type ChatMessage } from "@/lib/ai";
import { recordQuestion } from "@/lib/questions";
import { getGitHub } from "@/lib/github";
import { getProjects } from "@/lib/projects";
import { beat, liveCount } from "@/lib/presence";

const PORT = Number(process.env.PORT ?? 8787);

// HTML shell for the DOM app (served at /): same aesthetic (bg, CRT overlays, SEO), no xterm.
// The server-rendered profile block is in the HTML for crawlers but visually hidden (sr-only)
// for every visitor, JS or not: people see only the terminal.
const APP_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />${seoHead("/", HOME_TITLE)}
<link rel="icon" type="image/png" href="/favicon.png" />
<meta name="theme-color" content="#030c0d" />
<style>
  html,body{margin:0;height:100%;background:#030c0d;overflow:hidden;}
  #app{position:fixed;top:0;left:0;right:0;height:100dvh;box-sizing:border-box;}
  /* no filter on #app: the brightness(1.08) saturate(1.18) grade is baked into the colours
     (web/dom/tone.ts), because a viewport-sized filter re-runs on every pond frame (slow at 4K) */
  /* #root paints the text grid over the pond canvas (explicit z-index: the canvas must
     never composite above the text); cell size comes from --cw/--lh (metrics.ts) */
  #root{position:absolute;inset:0;z-index:1;color:#fbfffb;font:var(--fs,14px)/var(--lh,19px) ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
        -webkit-font-smoothing:antialiased;}
  #root input::placeholder{color:#5b6d64;opacity:1;}
  #root a{cursor:pointer;}
  /* 16px stops iOS auto-zoom on focus; the grid still sizes rows via --lh */
  @media (pointer: coarse){ #root input{font-size:16px;} }
  /* static scanlines: the old 4s opacity "flicker" moved their strength by ~2%, invisible, but
     re-composited the whole viewport ten times a second (very slow at 4K) */
  .crt-overlay{
    position:fixed;inset:0;z-index:10;pointer-events:none;
    background:repeating-linear-gradient(0deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 1px, rgba(0,0,0,0.32) 2px);
  }
  /* vignette + faint green tint in one layer; a normal-blend tint instead of mix-blend-mode:
     screen, which forced a full-viewport backdrop read every frame */
  .crt-vignette{
    position:fixed;inset:0;z-index:9;pointer-events:none;
    background:radial-gradient(140% 140% at 50% 50%, rgba(0,0,0,0) 65%, rgba(0,0,0,0.45) 100%), rgba(67,240,138,0.04);
  }
  .seo-content{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;}
</style>
</head>
<body>
<!--seo-body-->
<div id="app"><div id="root"></div></div>
<div class="crt-vignette"></div>
<div class="crt-overlay"></div>
<script type="module" src="/app.js"></script>
</body>
</html>`;

// The static profile page: the same profile block, visible, no terminal.
const PROFILE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />${seoHead(PROFILE_PATH, PROFILE_TITLE)}
<link rel="icon" type="image/png" href="/favicon.png" />
<meta name="theme-color" content="#030c0d" />
<style>
  html,body{margin:0;background:#030c0d;}${SEO_CSS}
</style>
</head>
<body>
<!--seo-body-->
</body>
</html>`;

const NOT_FOUND_HTML = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><title>Not found | xiao.sh</title></head>
<body style="background:#030c0d;color:#fbfffb;font:14px ui-monospace,monospace;padding:24px">
<p>404 - not found. <a style="color:#43f08a" href="/">xiao.sh</a></p>
</body>
</html>`;

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });

// /api/now-playing payload, cached 5s so many open tabs don't hammer Spotify
let nowCache: { at: number; body: string } | null = null;
async function nowPlayingJson(): Promise<string> {
  if (nowCache && Date.now() - nowCache.at < 5_000) return nowCache.body;
  const s = await getSpotify();
  const cur = s.isPlaying ? s.current : null;
  // derive the track id from the song url (https://open.spotify.com/track/{id})
  const id = cur?.songUrl?.split("/track/")[1]?.split("?")[0] || null;
  const previewUrl = id && cur ? await getPreviewUrl(id, cur.name, cur.artists[0] ?? "") : null;
  const body = JSON.stringify({
    playing: Boolean(cur),
    name: cur?.name ?? null,
    artists: cur?.artists ?? [],
    previewUrl,
  });
  nowCache = { at: Date.now(), body };
  return body;
}

// Same-origin policy for all mutating /api routes: the page's Origin must be an explicit
// allowed origin (localhost / PUBLIC_ORIGIN) or its host must equal the Host the page was
// served from (covers LAN IP / tunnel real-device access / *.workers.dev).
function sameOriginOk(req: Request): boolean {
  const origin = req.headers.get("origin") ?? "";
  const host = req.headers.get("host") ?? "";
  let originHost = "";
  try { originHost = origin ? new URL(origin).host : ""; } catch { originHost = ""; }
  const allowed = new Set([`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`]);
  if (process.env.PUBLIC_ORIGIN) allowed.add(process.env.PUBLIC_ORIGIN);
  return allowed.has(origin) || (originHost !== "" && originHost === host);
}

// /api/chat proxies OpenRouter, so rate-limit it: token bucket, 10 req/min per IP.
// ponytail: in-memory, cleared wholesale past 10k IPs — fine for a portfolio site. On the
// Worker the bucket is per isolate, so the cap is per Cloudflare location, not global.
const chatBuckets = new Map<string, { tokens: number; at: number }>();
function chatAllowed(ip: string): boolean {
  const now = Date.now();
  if (chatBuckets.size > 10_000) chatBuckets.clear();
  const b = chatBuckets.get(ip) ?? { tokens: 10, at: now };
  b.tokens = Math.min(10, b.tokens + ((now - b.at) / 60_000) * 10);
  b.at = now;
  chatBuckets.set(ip, b);
  if (b.tokens < 1) return false;
  b.tokens -= 1;
  return true;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });

// `ip` is the client address (CF-Connecting-IP behind Cloudflare). `waitUntil` keeps
// fire-and-forget work (analytics) alive past the response — required on Workers.
export async function handle(req: Request, ip: string, waitUntil: (p: Promise<unknown>) => void): Promise<Response> {
  const url = new URL(req.url);
  // --- data endpoints for the DOM client (thin wrappers over src/lib) ---
  if (url.pathname.startsWith("/api/") && req.method === "POST" && !sameOriginOk(req))
    return new Response("forbidden", { status: 403 });
  if (url.pathname === "/api/boot" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { distinctId?: unknown };
    const distinctId = typeof body.distinctId === "string" ? body.distinctId.slice(0, 64) : "anon";
    const linkedIn = await getLinkedInSnapshot();
    const visit = await recordVisit();
    waitUntil(capture(distinctId, "visit", { count: visit.count }));
    return json({ linkedIn, visit });
  }
  if (url.pathname === "/api/spotify") return json(await getSpotify());
  if (url.pathname === "/api/preview") {
    const id = url.searchParams.get("id") ?? "";
    const name = url.searchParams.get("name") ?? "";
    const artist = url.searchParams.get("artist") ?? "";
    return json({ url: id ? await getPreviewUrl(id, name, artist) : null });
  }
  if (url.pathname === "/api/github") return json(await getGitHub());
  // the daily cron's labels (KV) or the committed snapshot; the browser twin reads this
  if (url.pathname === "/api/projects") return json(await getProjects());
  if (url.pathname === "/api/chat" && req.method === "POST") {
    if (!chatAllowed(ip)) return json({ error: "rate limited — try again in a minute" }, 429);
    const body = (await req.json().catch(() => null)) as { messages?: unknown } | null;
    const messages = Array.isArray(body?.messages) ? (body.messages as ChatMessage[]) : null;
    const valid =
      messages &&
      messages.length <= 50 &&
      messages.every(
        (m) =>
          (m?.role === "user" || m?.role === "assistant") &&
          typeof m?.content === "string" &&
          m.content.length <= 2000,
      );
    if (!valid || !messages) return json({ error: "bad request" }, 400);
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (lastUser) await recordQuestion(lastUser.content);
    return json(await ask(messages));
  }
  if (url.pathname === "/api/presence" && req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { id?: unknown };
    if (typeof body.id === "string") beat(body.id.slice(0, 64));
    return json({ live: liveCount() });
  }
  if (url.pathname === "/api/event" && req.method === "POST") {
    const body = (await req.json().catch(() => null)) as
      | { distinctId?: unknown; event?: unknown; properties?: unknown }
      | null;
    if (body && typeof body.distinctId === "string" && typeof body.event === "string")
      waitUntil(
        capture(
          body.distinctId.slice(0, 64),
          body.event.slice(0, 64),
          body.properties && typeof body.properties === "object"
            ? (body.properties as Record<string, unknown>)
            : undefined,
        ),
      );
    return json({ ok: true });
  }
  if (url.pathname === "/api/now-playing")
    return new Response(await nowPlayingJson(), {
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  // SEO endpoints
  if (url.pathname === "/robots.txt") return new Response(robotsTxt(), { headers: { "content-type": "text/plain; charset=utf-8" } });
  if (url.pathname === "/sitemap.xml")
    return new Response(sitemapXml(await getProjects()), { headers: { "content-type": "application/xml; charset=utf-8" } });
  if (url.pathname === "/about") return new Response(null, { status: 301, headers: { location: PROFILE_PATH } });
  // the profile block lists the same projects the app shows, so it follows the cron too
  if (url.pathname === "/" || url.pathname === PROFILE_PATH) {
    const seo = seoBody(await getProjects());
    return html((url.pathname === "/" ? APP_HTML : PROFILE_HTML).replace("<!--seo-body-->", () => seo));
  }
  return html(NOT_FOUND_HTML, 404);
}
