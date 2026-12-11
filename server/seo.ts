// SEO surface for the web terminal. The terminal is a JS app, so every page also carries
// real meta + ProfilePage JSON-LD + a server-rendered profile block: the first paint and the
// crawler / no-JS view of `/`, and the whole of the static profile page at PROFILE_PATH.
import { profile } from "@/lib/profile";
import type { Project } from "@/lib/projects";

const ORIGIN = (process.env.PUBLIC_ORIGIN ?? "https://xiao.sh").replace(/\/$/, "");
export const PROFILE_PATH = "/jerry-xiao";
export const HOME_TITLE = `${profile.name} - ${profile.role} | xiao.sh`;
export const PROFILE_TITLE = `${profile.name} - Profile | xiao.sh`;
const DESC = `${profile.name} — ${profile.role}. CS @ ${profile.education}, based in ${profile.location}. Searchable projects, hackathon wins, and an AI you can ask about me — in a terminal UI right in the browser.`;
const [givenName, familyName] = profile.name.split(" ");

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

const person = {
  "@type": "Person",
  name: profile.name,
  givenName,
  familyName,
  url: `${ORIGIN}/`,
  image: `${ORIGIN}/og.png`,
  jobTitle: profile.role,
  alumniOf: { "@type": "CollegeOrUniversity", name: profile.education },
  homeLocation: profile.location,
  knowsAbout: profile.skills,
  sameAs: [profile.links.github, profile.links.linkedin, profile.links.x, profile.links.devpost],
  email: `mailto:${profile.links.email}`,
};

// <title>, meta, canonical and JSON-LD for the page at `path`
export function seoHead(path: string, title: string): string {
  const url = `${ORIGIN}${path}`;
  const ld = { "@context": "https://schema.org", "@type": "ProfilePage", url, name: title, mainEntity: person };
  return `
<title>${esc(title)}</title>
<meta name="description" content="${esc(DESC)}" />
<link rel="canonical" href="${url}" />
<meta property="og:type" content="profile" />
<meta property="og:site_name" content="xiao.sh" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(DESC)}" />
<meta property="og:url" content="${url}" />
<meta property="og:image" content="${ORIGIN}/og.png" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${esc(title)}" />
<script type="application/ld+json">${JSON.stringify(ld)}</script>`;
}

// shared look of the profile block (CRT palette, monospace); each page adds its own layout
export const SEO_CSS = `
  .seo-content{color:#fbfffb;font:14px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
               padding:24px max(24px, calc((100% - 80ch) / 2));box-sizing:border-box;}
  .seo-content h1{font-size:20px;margin:0 0 8px;}
  .seo-content h2{font-size:14px;color:#5b6d64;text-transform:uppercase;margin:24px 0 8px;}
  .seo-content ul{padding-left:2ch;}
  .seo-content a{color:#43f08a;}`;

const projectLabel = (p: Project) => (p.award ? ` (${p.award.place}, ${p.award.event})` : "");

export function seoBody(projects: Project[]): string {
  return `
<main class="seo-content">
  <nav><a href="/">xiao.sh terminal</a> · <a href="${PROFILE_PATH}">profile</a></nav>
  <h1>${esc(profile.name)}</h1>
  <p>${esc(profile.role)} · CS @ ${esc(profile.education)} · ${esc(profile.location)}</p>
  <p>${esc(DESC)}</p>
  <h2>Projects</h2>
  <ul>
    ${projects
      .map((p) => `<li>${p.githubUrl ? `<a href="${esc(p.githubUrl)}">${esc(p.title)}</a>` : esc(p.title)} — ${esc(p.summary)}${esc(projectLabel(p))}</li>`)
      .join("\n    ")}
  </ul>
  <h2>Elsewhere</h2>
  <ul>
    <li><a href="${esc(profile.links.github)}">GitHub</a></li>
    <li><a href="${esc(profile.links.linkedin)}">LinkedIn</a></li>
    <li><a href="${esc(profile.links.x)}">X</a></li>
    <li><a href="${esc(profile.links.devpost)}">Devpost</a></li>
    <li><a href="mailto:${esc(profile.links.email)}">Email</a></li>
  </ul>
</main>`;
}

export function robotsTxt() {
  // explicitly welcome AI crawlers
  return [
    "User-agent: *",
    "Allow: /",
    "User-agent: GPTBot",
    "Allow: /",
    "User-agent: PerplexityBot",
    "Allow: /",
    "User-agent: Google-Extended",
    "Allow: /",
    "User-agent: ClaudeBot",
    "Allow: /",
    "",
    `Sitemap: ${ORIGIN}/sitemap.xml`,
    "",
  ].join("\n");
}

// both pages list the projects, so they change when the newest project push does
export function sitemapXml(projects: Project[]) {
  const lastmod = projects.reduce((max, p) => (p.pushedAt > max ? p.pushedAt : max), "").slice(0, 10);
  const url = (path: string) => `  <url><loc>${ORIGIN}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ""}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${url("/")}
${url(PROFILE_PATH)}
</urlset>
`;
}
