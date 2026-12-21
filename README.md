# @particle-academy/fancy-seo

Server-rendered SEO for a Node or edge app: the head tags, JSON-LD, a sitemap
and a Markdown mirror of each page. A client-rendered app sets its `<head>`
after the script runs, so a crawler, a social card scraper or an LLM bot reads
an empty one. This package builds the head on the server, as a string you print
in the first response.

- **Framework-neutral.** It works on plain strings and the Fetch API's `Request`
  and `Response`. Zero runtime dependencies, no Node built-ins.
- **The TypeScript mirror of the PHP
  [`particle-academy/fancy-seo`](https://github.com/Particle-Academy/fancy-seo).**
  The head block, the JSON-LD and the sitemap are held byte for byte to what the
  PHP package prints.
- **Hostile text stays text.** A title or a JSON-LD value cannot close a tag, an
  attribute or a script.

<!-- fancy-agents-note:start -->
> **For agents.** This package is not listed on the Fancy MCP catalog server
> yet. The server, `https://ui.particle.academy/mcp` (streamable HTTP, no API key; MCP id
> `fancy-ui`), lists the released Fancy packages with install commands and
> docs. How an agent installs and uses this package is in [AGENTS.md](https://github.com/Particle-Academy/fancy-seo-js/blob/main/AGENTS.md).
<!-- fancy-agents-note:end -->

## Install

```bash
npm install @particle-academy/fancy-seo
```

Node 22 or later. Not on npm yet: 0.1.0 is the first version.

## Use

Build one instance for the site and share it. Nothing about a request is kept on
it.

```ts
import { FancySeo, softwareApplication, website } from "@particle-academy/fancy-seo";

export const seo = new FancySeo({
  siteName: "Example",
  siteUrl: "https://example.com",
  image: "/og/default.png",
  noindexRoutes: ["admin.*"],
  disallow: ["/admin"],
  jsonLd: [website({ name: "Example", url: "https://example.com/" })],
})
  .route("packages.show", ({ name }) => ({
    title: `${name} — Example`,
    jsonLd: softwareApplication({ name: name!, url: `https://example.com/packages/${name}` }),
  }))
  .sitemap(async (map) => {
    map.add("/", { priority: "1.0", changefreq: "daily" });
    map.addMany(await packagePaths());
  })
  .markdownUsing((path) => markdownFor(path)); // null when a page has none
```

Then, for each page:

```ts
const head = await seo.head(request, {
  route: "packages.show",        // what your router calls it, if it has names
  params: { name: "example" },
  seo: { description: "..." },   // this page's own values; they win
  nonce: cspNonce,
});
const html = `<!doctype html><html><head><meta charset="utf-8">${head}</head>...`;
```

Layers apply in this order: the constructor and `defaults()`, the route's
payload, `resolveUsing()`, then `seo` in the call. `jsonLd` adds up across them;
everything else replaces. An absent member falls through and `null` clears.

`handle(request)` answers `/sitemap.xml` and `/{path}.md`, and returns `null` for
everything else:

```ts
const response = (await seo.handle(request)) ?? (await app(request));
```

## robots.txt, llms.txt and the other files

This package does not write `robots.txt`, `llms.txt`, `security.txt` or
`humans.txt`.
[`@particle-academy/fancy-x-files`](https://www.npmjs.com/package/@particle-academy/fancy-x-files)
owns those for Node. (The PHP `fancy-seo` can serve simple versions of them; that
half was left out here on purpose.) The two fit together:

- give `disallow` the paths you `protect()` in `RobotsTxt`, so the sitemap never
  lists one;
- set `llmsTxt: true` once you serve `/llms.txt`, and every page links to it;
- if `fancy-x-files` serves your sitemap too, feed it from here:
  `Sitemap.fromArray({ urls: await seo.sitemapUrls() })`. `sitemapUrls()` does not
  apply `disallow`; `sitemapXml()` and `handle()` do.

## In the browser

With Inertia, `<Seo>` from
[`@particle-academy/fancy-inertia/seo`](https://www.npmjs.com/package/@particle-academy/fancy-inertia)
takes over these tags on navigation. It finds them by the `head-key` attributes
this package prints, and the payload names are the same in both. Without Inertia
those attributes do nothing.

## Check pages in CI

```ts
const report = await seo.validate(
  [{ route: "home", uri: "/" }, { route: "about", uri: "/about" }],
  { strict: true },
);
if (!report.ok) {
  console.error(report.findings);
  process.exit(1);
}
```

It finds missing and shared titles, titles and descriptions of the wrong length,
canonicals that are missing or not absolute, and broken JSON-LD.
`junitReport(report.findings)` gives a JUnit file.

## License

MIT
