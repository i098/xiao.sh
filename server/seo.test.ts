import { expect, test } from "bun:test";
import { handle } from "./routes";

const get = (path: string) => handle(new Request(`http://localhost${path}`), "test", () => {});

test("/ and /jerry-xiao serve the profile block, title and ProfilePage JSON-LD", async () => {
  for (const [path, title] of [["/", "Jerry Xiao - CS Student + Builder | xiao.sh"], ["/jerry-xiao", "Jerry Xiao - Profile | xiao.sh"]]) {
    const res = await get(path);
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain("<h1>Jerry Xiao</h1>");
    // visually hidden on the terminal page, readable on the profile page
    expect(html.includes("clip:rect")).toBe(path === "/");
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)![1]);
    expect(ld["@type"]).toBe("ProfilePage");
    expect(ld.url).toBe(`https://xiao.sh${path}`);
    expect(ld.mainEntity).toMatchObject({ "@type": "Person", name: "Jerry Xiao", givenName: "Jerry", familyName: "Xiao" });
    expect(ld.mainEntity.sameAs).toContain("https://x.com/inperspicuous");
    expect(ld.mainEntity.sameAs).toContain("https://devpost.com/undeemed");
  }
});

test("/about redirects to /jerry-xiao; unknown paths and /llms.txt are 404", async () => {
  const about = await get("/about");
  expect(about.status).toBe(301);
  expect(about.headers.get("location")).toBe("/jerry-xiao");
  for (const path of ["/nope", "/llms.txt", "/api/nope"]) expect((await get(path)).status).toBe(404);
});

test("sitemap lists both pages with lastmod", async () => {
  const xml = await (await get("/sitemap.xml")).text();
  const locs = [...xml.matchAll(/<loc>(.*?)<\/loc><lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)].map((m) => m[1]);
  expect(locs).toEqual(["https://xiao.sh/", "https://xiao.sh/jerry-xiao"]);
});
