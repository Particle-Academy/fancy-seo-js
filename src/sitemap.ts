import { escapeXmlText, isAbsolute, trimStartSlashes } from "./text.js";

/** Same member names as `fancy-x-files`' `Sitemap`, so a list of these is its `urls`. */
export interface SitemapUrl {
  loc: string;
  priority: string;
  changefreq: string;
  lastmod?: string;
}

export interface SitemapUrlOptions {
  priority?: string | number;
  changefreq?: string;
  lastmod?: string | null;
}

/** Collects sitemap URLs. Paths resolve against the site URL; `http(s)://` URLs pass through. */
export class SitemapBuilder {
  private readonly urls: SitemapUrl[] = [];

  constructor(private readonly siteUrl: string) {}

  add(path: string, options: SitemapUrlOptions = {}): this {
    const url: SitemapUrl = {
      loc: isAbsolute(path) ? path : `${this.siteUrl}/${trimStartSlashes(path)}`,
      priority: String(options.priority ?? "0.5"),
      changefreq: options.changefreq ?? "weekly",
    };
    if (options.lastmod !== undefined && options.lastmod !== null) url.lastmod = options.lastmod;
    this.urls.push(url);
    return this;
  }

  addMany(paths: Iterable<string>, options: Omit<SitemapUrlOptions, "lastmod"> = {}): this {
    for (const path of paths) this.add(path, options);
    return this;
  }

  all(): SitemapUrl[] {
    return [...this.urls];
  }

  toXml(): string {
    return sitemapXml(this.urls);
  }
}

/** A sitemaps.org `<urlset>`. An empty list is a valid, empty document. */
export function sitemapXml(urls: readonly SitemapUrl[]): string {
  const rows = urls.map((url) => {
    const lastmod = url.lastmod && url.lastmod !== "0" ? `<lastmod>${escapeXmlText(url.lastmod)}</lastmod>` : "";
    return (
      `  <url><loc>${escapeXmlText(url.loc)}</loc>${lastmod}` +
      `<changefreq>${escapeXmlText(url.changefreq)}</changefreq>` +
      `<priority>${escapeXmlText(url.priority)}</priority></url>\n`
    );
  });
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join("")}</urlset>\n`
  );
}
