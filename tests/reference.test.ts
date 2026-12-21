/**
 * Byte-for-byte parity with the PHP package. Every expected value here was
 * printed by PHP (scripts/build-php-reference.php), never by this port.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FancySeo,
  SitemapBuilder,
  article,
  breadcrumbList,
  collectionPage,
  encodeJsonLd,
  faqPage,
  howTo,
  junitReport,
  organization,
  softwareApplication,
  softwareSourceCode,
  website,
  type FancySeoOptions,
  type Finding,
  type SeoData,
  type SeoPayload,
} from "../src/index";
import { matchesPattern } from "../src/text";
import { urlPath } from "../src/url-path";

interface HeadRow {
  name: string;
  options: FancySeoOptions;
  target: string;
  defaults?: SeoPayload;
  routes?: Record<string, SeoPayload>;
  route?: string;
  resolvers?: SeoPayload[];
  noindexRoutes?: string[];
  seo?: SeoPayload;
  nonce?: string;
  llmsTxt?: boolean;
  data: SeoData;
  html: string;
}
interface SitemapRow {
  name: string;
  siteUrl: string;
  entries: Array<{ path: string; priority?: string; changefreq?: string; lastmod?: string }>;
  disallow: string[];
  urls: Array<{ loc: string; priority: string; changefreq: string; lastmod: string | null }>;
  xml: string;
}
interface ValidateRow {
  name: string;
  options: FancySeoOptions;
  pages: Array<{ route: string; uri: string; seo?: SeoPayload; throws?: string }>;
  json: { findings: Finding[]; summary: { errors: number; warnings: number } };
  junit: string;
  exit: number;
  strictExit: number;
}
interface Reference {
  source: { package: string; version: string };
  heads: HeadRow[];
  jsonLd: Array<{ builder: string; args: unknown[]; json: string }>;
  values: Array<{ value: unknown; json: string }>;
  sitemaps: SitemapRow[];
  parsed: Array<{ url: string; path: string }>;
  globs: Array<[string, string, boolean]>;
  markdown: Array<{ target: string; path: string | null; status: number; type?: string; body?: string }>;
  validate: ValidateRow[];
  strings: string[];
}

const REFERENCE = JSON.parse(
  readFileSync(new URL("./fixtures/php-reference.json", import.meta.url), "utf8"),
) as Reference;

it("holds the rows it claims to", () => {
  const { source, ...sections } = REFERENCE;
  expect(source).toEqual({ package: "particle-academy/fancy-seo", version: "0.7.0" });
  expect(Object.fromEntries(Object.entries(sections).map(([name, rows]) => [name, rows.length]))).toEqual({
    heads: 88,
    jsonLd: 277,
    values: 18,
    sitemaps: 6,
    parsed: 140,
    globs: 391,
    markdown: 31,
    validate: 5,
    strings: 29,
  });
});

describe("resolution and the head block", () => {
  it.each(REFERENCE.heads.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    const seo = new FancySeo({ ...row.options, llmsTxt: row.llmsTxt });
    if (row.defaults) seo.defaults(row.defaults);
    if (row.noindexRoutes) seo.noindexRoutes(row.noindexRoutes);
    for (const [name, payload] of Object.entries(row.routes ?? {})) seo.route(name, () => payload);
    for (const payload of row.resolvers ?? []) seo.resolveUsing(() => payload);

    const context = { route: row.route, seo: row.seo };
    expect(await seo.forRequest(row.target, context)).toEqual(row.data);
    expect(await seo.head(row.target, { ...context, nonce: row.nonce })).toBe(row.html);
  });
});

describe("JSON-LD", () => {
  const builders = {
    website,
    organization,
    softwareApplication,
    softwareSourceCode,
    article,
    breadcrumbList,
    faqPage,
    howTo,
    collectionPage,
  } as unknown as Record<string, (...args: unknown[]) => unknown>;

  it.each(Object.keys(builders))("%s prints PHP's node", (name) => {
    const rows = REFERENCE.jsonLd.filter((row) => row.builder === name);
    expect(rows.length).toBeGreaterThanOrEqual(30);
    for (const row of rows) expect(encodeJsonLd(builders[name]!(...row.args))).toBe(row.json);
  });

  it("encodes a host's own values the same way", () => {
    for (const row of REFERENCE.values) expect(encodeJsonLd(row.value)).toBe(row.json);
  });
});

describe("sitemap", () => {
  it.each(REFERENCE.sitemaps.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    const fill = (map: SitemapBuilder): void => {
      for (const { path, ...options } of row.entries) map.add(path, options);
    };
    const seo = new FancySeo({ siteUrl: row.siteUrl, disallow: row.disallow }).sitemap(fill);
    const urls = (await seo.sitemapUrls()).map((url) => ({ ...url, lastmod: url.lastmod ?? null }));
    expect(urls).toEqual(row.urls);
    expect(await seo.sitemapXml()).toBe(row.xml);
  });

  it("sees the path PHP's parse_url sees", () => {
    for (const { url, path } of REFERENCE.parsed) expect([url, urlPath(url)]).toEqual([url, path]);
  });
});

it("matches route patterns as PHP does", () => {
  for (const [pattern, value, matches] of REFERENCE.globs) {
    expect([pattern, value, matchesPattern(pattern, value)]).toEqual([pattern, value, matches]);
  }
});

describe("the markdown route", () => {
  it.each(REFERENCE.markdown.map((row) => [row.target, row] as const))("%s", async (target, row) => {
    let seen: string | null = null;
    const seo = new FancySeo().markdownUsing((path) => {
      seen = path;
      return path === "/nope" ? null : `# ${path}\n`;
    });
    // The target as sent. `new Request()` would normalise it before we saw it.
    const response = await seo.handle({ method: "GET", url: `https://example.com${target}` } as Request);
    expect(seen).toBe(row.path);
    expect(response?.status ?? 404).toBe(row.status);
    if (response) {
      expect(response.headers.get("Content-Type")).toBe(row.type);
      expect(await response.text()).toBe(row.body);
    }
  });
});

describe("validate", () => {
  it.each(REFERENCE.validate.map((row) => [row.name, row] as const))("%s", async (_name, row) => {
    const seo = new FancySeo(row.options);
    for (const page of row.pages) {
      if (page.throws !== undefined) {
        seo.route(page.route, () => {
          throw new Error(page.throws);
        });
      }
    }
    const pages = row.pages.map(({ route, uri, seo: payload }) => ({ route, uri, seo: payload }));
    const report = await seo.validate(pages);
    expect({ findings: report.findings, summary: report.summary }).toEqual(row.json);
    expect(report.ok ? 0 : 1).toBe(row.exit);
    expect((await seo.validate(pages, { strict: true })).ok ? 0 : 1).toBe(row.strictExit);

    // PHP leaves `"` as it is inside the attributes, which is not XML. Apart from
    // that one character the documents are equal.
    const junit = junitReport(report.findings);
    expect(junit.replaceAll("&quot;", '"')).toBe(row.junit);
    for (const [, name] of junit.matchAll(/<testcase name="(.*?)"><(?:failure|warning) message="/g)) {
      expect(name).not.toContain('"');
    }
  });
});
