import { renderHead, type SeoData } from "./head.js";
import { lintSeo, type Finding, type ValidationReport } from "./lint.js";
import { SitemapBuilder, sitemapXml, type SitemapUrl } from "./sitemap.js";
import {
  isAbsolute,
  matchesPattern,
  percentDecode,
  requestPath,
  trimEndSlashes,
  trimStartSlashes,
  type RequestLike,
} from "./text.js";
import { isDisallowed } from "./url-path.js";

/**
 * What a page says about itself. The names are those of `<Seo>` in
 * `@particle-academy/fancy-inertia/seo`. An absent member falls through to the
 * layer below; `null` clears what that layer set.
 */
export interface SeoPayload {
  title?: string | null;
  description?: string | null;
  /** Absolute. Defaults to the site URL and the request's path. */
  canonical?: string | null;
  /** Social card image: absolute, or a path on the site. */
  image?: string | null;
  imageAlt?: string | null;
  imageWidth?: number | null;
  imageHeight?: number | null;
  imageType?: string | null;
  /** Open Graph type. */
  type?: string | null;
  siteName?: string | null;
  /** The site's origin, `https://example.com`. */
  siteUrl?: string | null;
  locale?: string | null;
  robots?: string | null;
  noindex?: boolean | null;
  keywords?: string | string[] | null;
  twitterCard?: string | null;
  twitterSite?: string | null;
  themeColor?: string | null;
  /** Nodes add to those of the layer below, unlike every other member. */
  jsonLd?: object | object[] | null;
}

export interface FancySeoOptions extends SeoPayload {
  /** The robots directive of a page with `noindex`. */
  noindexRobots?: string;
  /** Route-name patterns that are always noindex, `admin.*`. */
  noindexRoutes?: string[];
  /** Paths the sitemap must never list. Give it the same list as robots.txt. */
  disallow?: string[];
  /** A CSP nonce that does not change per request. */
  nonce?: string | null;
  /** The site serves `/llms.txt`: link to it from every page. */
  llmsTxt?: boolean;
}

type Awaitable<T> = T | Promise<T>;
export type RouteParams = Readonly<Record<string, string | undefined>>;
export type RouteResolver = SeoPayload | ((params: RouteParams) => Awaitable<SeoPayload>);
export type SeoResolver = (request: RequestLike, context: SeoContext) => Awaitable<SeoPayload>;
export type SitemapProvider = (map: SitemapBuilder) => Awaitable<unknown>;
export type MarkdownRenderer = (path: string) => Awaitable<string | null | undefined>;

/** What the host's router knows about the request. */
export interface SeoContext {
  /** The route's name, for `route()` resolvers and noindex patterns. */
  route?: string | null;
  params?: RouteParams;
  /** The page's own payload. It has the last word. */
  seo?: SeoPayload | null;
}

export interface PageToValidate {
  route: string;
  /** Its path, `/about`. */
  uri: string;
  params?: RouteParams;
  seo?: SeoPayload | null;
}

const ROBOTS = "index, follow, max-image-preview:large";

/**
 * Server-rendered SEO for one site. Build one at start-up and share it: nothing
 * about a request is kept on it, so a page's payload cannot reach another
 * visitor's response.
 */
export class FancySeo {
  private base: SeoPayload;
  private readonly routes = new Map<string, RouteResolver>();
  private readonly resolvers: SeoResolver[] = [];
  private readonly noindexPatterns: string[];
  private readonly sitemapProviders: SitemapProvider[] = [];
  private markdownRenderer: MarkdownRenderer | null = null;

  constructor(private readonly options: FancySeoOptions = {}) {
    this.base = {
      siteName: options.siteName,
      siteUrl: options.siteUrl,
      title: options.title,
      description: options.description,
      canonical: options.canonical,
      image: options.image,
      locale: options.locale,
      type: options.type,
      noindex: options.noindex,
      twitterCard: options.twitterCard,
      twitterSite: options.twitterSite,
      themeColor: options.themeColor,
      robots: options.robots,
      jsonLd: options.jsonLd,
      keywords: options.keywords,
    };
    this.noindexPatterns = [...(options.noindexRoutes ?? [])];
  }

  /** Replace members of the site-wide baseline. */
  defaults(payload: SeoPayload): this {
    this.base = override(this.base, payload);
    return this;
  }

  /** The payload of a named route, or a function of its parameters. */
  route(name: string, resolver: RouteResolver): this {
    this.routes.set(name, resolver);
    return this;
  }

  /** A resolver for every request, applied after the route's own. */
  resolveUsing(resolver: SeoResolver): this {
    this.resolvers.push(resolver);
    return this;
  }

  noindexRoutes(patterns: string[]): this {
    this.noindexPatterns.push(...patterns);
    return this;
  }

  /** Register something that adds URLs to the sitemap. */
  sitemap(provider: SitemapProvider): this {
    this.sitemapProviders.push(provider);
    return this;
  }

  /** Register the Markdown of a page, by path. Null means there is none. */
  markdownUsing(renderer: MarkdownRenderer): this {
    this.markdownRenderer = renderer;
    return this;
  }

  /** The site's origin, without a trailing slash. */
  baseUrl(): string {
    return trimEndSlashes(this.base.siteUrl ?? "");
  }

  /** Defaults, then the route's payload, then `resolveUsing()`, then `context.seo`. */
  async forRequest(request: RequestLike, context: SeoContext = {}): Promise<SeoData> {
    let data = this.base;
    const route = context.route ?? null;
    const resolver = route === null ? undefined : this.routes.get(route);
    if (resolver !== undefined) {
      data = layer(data, typeof resolver === "function" ? await resolver(context.params ?? {}) : resolver);
    }
    for (const resolve of this.resolvers) data = layer(data, await resolve(request, context));
    if (context.seo) data = layer(data, context.seo);

    const siteUrl = trimEndSlashes(data.siteUrl ?? "");
    const siteName = data.siteName ?? "";
    const noindex = data.noindex ?? this.isNoindexRoute(route);
    const path = requestPath(request);

    return {
      title: data.title ?? siteName,
      description: data.description ?? "",
      canonical: data.canonical ?? `${siteUrl}/${path}`,
      image: absoluteImage(data.image ?? "", siteUrl),
      type: data.type ?? "website",
      siteName,
      locale: data.locale ?? "en_US",
      robots: noindex
        ? (this.options.noindexRobots ?? "noindex, nofollow")
        : (data.robots ?? this.options.robots ?? ROBOTS),
      jsonLd: list(data.jsonLd),
      keywords: list(data.keywords),
      twitterSite: data.twitterSite ?? null,
      themeColor: data.themeColor ?? null,
      twitterCard: data.twitterCard ?? "summary_large_image",
      imageAlt: data.imageAlt ?? this.options.imageAlt ?? null,
      imageWidth: data.imageWidth ?? this.options.imageWidth ?? null,
      imageHeight: data.imageHeight ?? this.options.imageHeight ?? null,
      imageType: data.imageType ?? this.options.imageType ?? null,
    };
  }

  /** The head block of a page, to print inside `<head>`. */
  async head(request: RequestLike, context: SeoContext & { nonce?: string | null } = {}): Promise<string> {
    return renderHead(await this.forRequest(request, context), {
      nonce: context.nonce ?? this.options.nonce ?? null,
      llmsTxtUrl: this.options.llmsTxt ? `${this.baseUrl()}/llms.txt` : null,
    });
  }

  /** Every URL the providers added, disallowed ones included. */
  async sitemapUrls(): Promise<SitemapUrl[]> {
    const builder = new SitemapBuilder(this.baseUrl());
    for (const [i, provider] of this.sitemapProviders.entries()) {
      const before = builder.all().length;
      const returned = await provider(builder);
      // A provider that returned a list and added nothing meant to add it. Its
      // return value is ignored, so without this the site would serve a valid,
      // empty sitemap and nothing would say why.
      if (builder.all().length === before && isIterable(returned)) {
        throw new TypeError(
          `Sitemap provider #${i + 1} returned ${[...returned].length} URL(s) instead of adding them, so they were ` +
            "dropped. Call map.add(path) or map.addMany(paths) on the builder it is given.",
        );
      }
    }
    return builder.all();
  }

  /** The sitemap document, without any URL whose path is in `disallow` or below it. */
  async sitemapXml(): Promise<string> {
    const disallow = this.options.disallow ?? [];
    return sitemapXml((await this.sitemapUrls()).filter((url) => !isDisallowed(url.loc, disallow)));
  }

  /** The Markdown of a page by path (`/docs/intro`), or null. */
  async renderMarkdown(path: string): Promise<string | null> {
    return (await this.markdownRenderer?.(path)) ?? null;
  }

  /**
   * Answer `/sitemap.xml` (once a provider is registered) and `/{path}.md` (once
   * a renderer is). Null for anything else, so the host's own routes and its 404
   * still apply; try the host's routes first if some of them end in `.md`.
   */
  async handle(request: Request): Promise<Response | null> {
    if (request.method !== "GET" && request.method !== "HEAD") return null;
    const path = requestPath(request);
    let body: string | null = null;
    let type = "text/markdown; charset=utf-8";
    if (path === "sitemap.xml" && this.sitemapProviders.length > 0) {
      body = await this.sitemapXml();
      type = "application/xml; charset=utf-8";
    } else if (this.markdownRenderer !== null) {
      const page = percentDecode(path);
      if (page !== null && page.endsWith(".md")) {
        body = await this.renderMarkdown(`/${trimStartSlashes(page.slice(0, -3))}`);
      }
    }
    if (body === null) return null;
    return new Response(request.method === "HEAD" ? null : body, { headers: { "Content-Type": type } });
  }

  /**
   * Lint the resolved SEO of a list of pages, for CI. Pages that resolve to
   * noindex are skipped: a missing title there is not a defect.
   */
  async validate(pages: Iterable<PageToValidate>, options: { strict?: boolean } = {}): Promise<ValidationReport> {
    const findings: Finding[] = [];
    const titles = new Map<string, string[]>();
    for (const { route, uri, params, seo } of pages) {
      let data: SeoData;
      try {
        data = await this.forRequest(uri, { route, params, seo });
      } catch (thrown) {
        const reason = thrown instanceof Error ? thrown.message : String(thrown);
        findings.push({ route, uri, severity: "error", message: `Resolver threw: ${reason}` });
        continue;
      }
      if (data.robots.includes("noindex")) continue;
      for (const finding of lintSeo(data)) findings.push({ route, uri, ...finding });
      const sharing = titles.get(data.title);
      if (sharing) sharing.push(route);
      else titles.set(data.title, [route]);
    }
    for (const [title, routes] of titles) {
      if (title === "" || routes.length === 1) continue;
      for (const route of routes) {
        const message = `Duplicate <title> "${title}" shared by ${routes.length} routes`;
        findings.push({ route, uri: "", severity: "error", message });
      }
    }
    const errors = findings.filter((f) => f.severity === "error").length;
    const warnings = findings.length - errors;
    return {
      ok: errors === 0 && !(options.strict && warnings > 0),
      findings,
      summary: { errors, warnings },
    };
  }

  private isNoindexRoute(name: string | null): boolean {
    return name !== null && this.noindexPatterns.some((pattern) => matchesPattern(pattern, name));
  }
}

function override(base: SeoPayload, payload: SeoPayload): SeoPayload {
  const given = Object.entries(payload).filter(([, value]) => value !== undefined);
  return { ...base, ...Object.fromEntries(given) };
}

/** As `override`, except that JSON-LD nodes add to the ones below. */
function layer(base: SeoPayload, payload: SeoPayload): SeoPayload {
  const out = override(base, payload);
  if (payload.jsonLd !== undefined && payload.jsonLd !== null) {
    out.jsonLd = [...list(base.jsonLd), ...list(payload.jsonLd)];
  }
  return out;
}

function list<T>(value: T | T[] | null | undefined): T[] {
  if (value === null || value === undefined) return [];
  return Array.isArray(value) ? [...value] : [value];
}

function absoluteImage(image: string, siteUrl: string): string | null {
  if (image === "") return null;
  return isAbsolute(image) ? image : `${siteUrl}/${trimStartSlashes(image)}`;
}

function isIterable(value: unknown): value is Iterable<unknown> {
  return typeof value === "object" && value !== null && Symbol.iterator in value;
}
