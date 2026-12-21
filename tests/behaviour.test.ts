/**
 * What has no row in the PHP reference: concurrency, promises, the Fetch API,
 * and the few places this port answers differently on purpose.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FancySeo,
  SitemapBuilder,
  article,
  encodeJsonLd,
  junitReport,
  lintSeo,
  renderHead,
  sitemapXml,
  website,
} from "../src/index";
import { matchesPattern, requestPath, trimEndSlashes } from "../src/text";
import { urlPath } from "../src/url-path";

const strings = (
  JSON.parse(readFileSync(new URL("./fixtures/php-reference.json", import.meta.url), "utf8")) as { strings: string[] }
).strings;
const site = { siteName: "Example", siteUrl: "https://example.com" };

describe("resolution", () => {
  it("awaits resolvers and gives them what the router knows", async () => {
    const seen: unknown[] = [];
    const seo = new FancySeo(site)
      .route("posts.show", async (params) => ({ title: `Post ${params.id}` }))
      .resolveUsing(async (request, context) => {
        seen.push(request, context.route);
        return { description: "From everywhere" };
      });
    const data = await seo.forRequest("/posts/7", { route: "posts.show", params: { id: "7" } });
    expect(data).toMatchObject({ title: "Post 7", description: "From everywhere" });
    expect(seen).toEqual(["/posts/7", "posts.show"]);
  });

  it("keeps nothing about a request on the shared instance", async () => {
    const seo = new FancySeo({ ...site, jsonLd: [website({ name: "Example", url: "https://example.com/" })] }).resolveUsing(
      () => new Promise((resolve) => setTimeout(() => resolve({}), 5)),
    );
    const [mine, theirs] = await Promise.all([
      seo.forRequest("/mine", { seo: { title: "Mine", noindex: true, jsonLd: { "@type": "Secret" } } }),
      seo.forRequest("/theirs"),
    ]);
    expect(mine).toMatchObject({ title: "Mine", robots: "noindex, nofollow" });
    expect(theirs).toMatchObject({ title: "Example", canonical: "https://example.com/theirs" });
    expect(theirs.jsonLd).toHaveLength(1);
    mine.jsonLd.push("mutated");
    expect((await seo.forRequest("/")).jsonLd).toHaveLength(1);
  });

  it("an undefined member falls through, a null one clears", async () => {
    const seo = new FancySeo({ ...site, title: "Default", twitterSite: "@example" });
    const data = await seo.forRequest("/", { seo: { title: undefined, twitterSite: null } });
    expect(data).toMatchObject({ title: "Default", twitterSite: null });
  });

  it("takes one JSON-LD node without a list", async () => {
    const node = website({ name: "Example", url: "https://example.com/" });
    expect((await new FancySeo(site).forRequest("/", { seo: { jsonLd: node } })).jsonLd).toEqual([node]);
  });

  it("reads the path of a Fetch request, a URL, a Node request and a string alike", async () => {
    const seo = new FancySeo(site);
    const url = "https://internal.example:8080/a/b/?q=1";
    for (const request of [new Request(url), new URL(url), { url: "/a/b/?q=1" }, "/a/b/", url]) {
      expect((await seo.forRequest(request)).canonical).toBe("https://example.com/a/b");
    }
    expect((await seo.forRequest("https://internal.example")).canonical).toBe("https://example.com/");
    expect((await seo.forRequest({})).canonical).toBe("https://example.com/");
  });
});

describe("hostile text", () => {
  /** Markup the block may contain, once every quoted attribute value and text is dropped. */
  const TAGS = /<title inertia>[^<>]*<\/title>|<(?:meta|link)(?: [a-z-]+="[^"<>]*")+>|<script type="application\/ld\+json"(?: nonce="[^"<>]*")?>[^<>]*<\/script>/g;

  it("cannot add, close or reopen a tag, whatever the member", async () => {
    for (const text of strings) {
      const html = await new FancySeo({ ...site, llmsTxt: true }).head(`/${text}`, {
        nonce: text,
        seo: {
          title: text,
          description: text,
          canonical: text,
          image: text,
          imageAlt: text,
          imageType: text,
          siteName: text,
          siteUrl: text,
          themeColor: text,
          keywords: text,
          jsonLd: [article({ headline: text, url: text }), { [text]: text }],
        },
      });
      expect(html.replace(TAGS, "").trim()).toBe("");
    }
  });

  it("JSON-LD still parses to the value that went in", () => {
    for (const text of strings) {
      const node = { [text]: [text, { deep: text }] };
      expect(JSON.parse(encodeJsonLd(node)!)).toEqual(node);
    }
  });

  it("replaces half a surrogate pair, which UTF-8 cannot carry", async () => {
    const html = await new FancySeo(site).head("/", { seo: { title: "a\uD83D b \u{1F680} \uDE80" } });
    expect(html).toContain("<title inertia>a� b \u{1F680} �</title>");
    expect(sitemapXml([{ loc: "\uD83D", priority: "1", changefreq: "daily" }])).toContain("<loc>�</loc>");
  });

  it("stays linear on a megabyte of the worst input", () => {
    const started = performance.now();
    const slashes = `${"/".repeat(1_000_000)}x`;
    trimEndSlashes(slashes);
    requestPath(slashes);
    urlPath(slashes);
    urlPath("a:".repeat(500_000));
    matchesPattern(`${"*a".repeat(200)}*b`, "a".repeat(100_000));
    renderHeadOf("<&\"'".repeat(250_000));
    expect(performance.now() - started).toBeLessThan(3000);
  });

  function renderHeadOf(title: string): string {
    return renderHead({
      title,
      description: "",
      canonical: "",
      image: null,
      type: "website",
      siteName: "",
      locale: "en_US",
      robots: "",
      jsonLd: [],
      keywords: [],
      twitterSite: null,
      themeColor: null,
      twitterCard: "summary",
      imageAlt: null,
      imageWidth: null,
      imageHeight: null,
      imageType: null,
    });
  }
});

/**
 * Each was a case where the PHP package printed something broken. fancy-seo
 * fixed them after 0.7.0 and now answers the same; these stay as the port's own
 * pins, since the reference fixture has no hostile row for most of them.
 */
describe("broken in PHP 0.7.0, now the same in both", () => {
  it("escapes every sitemap member, not only the URL", () => {
    const xml = sitemapXml([{ loc: "/", priority: "<p>", changefreq: "a&b", lastmod: "</lastmod><loc>x" }]);
    expect(xml).toContain("<lastmod>&lt;/lastmod&gt;&lt;loc&gt;x</lastmod>");
    expect(xml).toContain("<changefreq>a&amp;b</changefreq><priority>&lt;p&gt;</priority>");
  });

  it("escapes quotes in JUnit attributes", () => {
    const xml = junitReport([{ route: "a", uri: "/", severity: "error", message: 'Duplicate <title> "T"' }]);
    expect(xml).toContain('message="Duplicate &lt;title&gt; &quot;T&quot;"');
  });

  it("leaves out a node with no JSON form, and says so when linting", async () => {
    const cycle: Record<string, unknown> = { "@context": "x", "@type": "Loop" };
    cycle.self = cycle;
    const bad = [cycle, { "@context": "x", "@type": "Big", n: 1n }, { "@context": "x", "@type": "Inf", n: Infinity }];
    const seo = new FancySeo(site);
    expect(await seo.head("/", { seo: { jsonLd: bad } })).not.toContain("<script");
    const messages = lintSeo(await seo.forRequest("/", { seo: { jsonLd: bad } })).map((f) => f.message);
    for (const [i, type] of ["Loop", "Big", "Inf"].entries()) {
      expect(messages).toContain(`JSON-LD node #${i} (@type ${type}) is not JSON-serialisable`);
    }
  });

  it("serves the front page's Markdown at /.md", async () => {
    const seo = new FancySeo().markdownUsing((path) => `# ${path}`);
    expect(await (await seo.handle(new Request("https://example.com/.md")))!.text()).toBe("# /");
  });
});

describe("sitemap providers", () => {
  it("run in order and may be async or return the builder", async () => {
    const seo = new FancySeo(site)
      .sitemap((map) => map.add("/", { priority: 1 }))
      .sitemap(async (map) => {
        await Promise.resolve();
        map.addMany(new Set(["a", "b"]), { changefreq: "daily" });
      })
      .sitemap(() => undefined);
    expect(await seo.sitemapUrls()).toEqual([
      { loc: "https://example.com/", priority: "1", changefreq: "weekly" },
      { loc: "https://example.com/a", priority: "0.5", changefreq: "daily" },
      { loc: "https://example.com/b", priority: "0.5", changefreq: "daily" },
    ]);
  });

  it("refuse a list that was returned instead of added", async () => {
    const seo = new FancySeo(site).sitemap((map) => map.add("/")).sitemap(async () => ["/a", "/b"]);
    await expect(seo.sitemapUrls()).rejects.toThrow("Sitemap provider #2 returned 2 URL(s) instead of adding them");
    // Adding and also returning a list is untidy, not broken.
    await expect(new FancySeo(site).sitemap((map) => [map.add("/")]).sitemapUrls()).resolves.toHaveLength(1);
  });

  it("the builder renders on its own", () => {
    const map = new SitemapBuilder("https://example.com").add("/a", { lastmod: "2026-12-21" });
    expect(map.toXml()).toBe(sitemapXml(map.all()));
  });
});

describe("handle", () => {
  it("never asks the renderer for a path that is not UTF-8", async () => {
    const seen: string[] = [];
    const seo = new FancySeo().markdownUsing((path) => {
      seen.push(path);
      return "# Anything";
    });
    expect(await seo.handle(new Request("https://example.com/%FF.md"))).toBeNull();
    expect(await seo.handle(new Request("https://example.com/%E9.md"))).toBeNull();
    expect(seen).toEqual([]);
  });

  const seo = new FancySeo({ ...site, disallow: ["/admin"] })
    .sitemap((map) => map.addMany(["/", "/admin/users"]))
    .markdownUsing(async (path) => (path === "/docs/intro" ? "# Intro\n" : null));

  it("serves the sitemap, without what robots.txt disallows", async () => {
    const response = (await seo.handle(new Request("https://example.com/sitemap.xml?x=1")))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/xml; charset=utf-8");
    const xml = await response.text();
    expect(xml).toContain("<loc>https://example.com/</loc>");
    expect(xml).not.toContain("admin");
  });

  it("answers HEAD without a body", async () => {
    const response = (await seo.handle(new Request("https://example.com/docs/intro.md", { method: "HEAD" })))!;
    expect(response.headers.get("Content-Type")).toBe("text/markdown; charset=utf-8");
    expect(response.body).toBeNull();
  });

  it("returns null for everything that is not its own", async () => {
    for (const [url, init] of [
      ["https://example.com/", {}],
      ["https://example.com/robots.txt", {}],
      ["https://example.com/llms.txt", {}],
      ["https://example.com/docs/other.md", {}],
      ["https://example.com/docs/%FF.md", {}],
      ["https://example.com/docs/intro.md", { method: "POST" }],
      ["https://example.com/sitemap.xml", { method: "DELETE" }],
    ] as const) {
      expect(await seo.handle(new Request(url, init))).toBeNull();
    }
    const bare = new FancySeo(site);
    expect(await bare.handle(new Request("https://example.com/sitemap.xml"))).toBeNull();
    expect(await bare.handle(new Request("https://example.com/a.md"))).toBeNull();
    expect(await bare.renderMarkdown("/a")).toBeNull();
  });
});
