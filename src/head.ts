import { encodeJsonLd } from "./json-ld.js";
import { escapeHtml } from "./text.js";

/** The resolved SEO of one page: every default applied, every URL made absolute. */
export interface SeoData {
  title: string;
  description: string;
  canonical: string;
  image: string | null;
  type: string;
  siteName: string;
  locale: string;
  robots: string;
  jsonLd: unknown[];
  keywords: string[];
  twitterSite: string | null;
  themeColor: string | null;
  twitterCard: string;
  imageAlt: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  imageType: string | null;
}

export interface HeadOptions {
  /** CSP nonce for the JSON-LD scripts. */
  nonce?: string | null;
  /** Absolute URL of the site's `/llms.txt`, for the alternate link. */
  llmsTxtUrl?: string | null;
}

/** PHP reads "0" as empty in the places this guards, and the two must agree on what is printed. */
const filled = (value: string | null | undefined): value is string =>
  value !== null && value !== undefined && value !== "" && value !== "0";

/**
 * The head block as a string, to print inside `<head>` in the first response.
 *
 * `head-key` and `<title inertia>` are the handles
 * `@particle-academy/fancy-inertia/seo` uses to replace these tags in the
 * browser. Without Inertia they do nothing.
 */
export function renderHead(data: SeoData, options: HeadOptions = {}): string {
  const lines: string[] = [];
  const meta = (attribute: "name" | "property", key: string, content: string | number): void => {
    lines.push(`<meta head-key="${key}" ${attribute}="${key}" content="${escapeHtml(String(content))}">`);
  };
  // The PHP package leaves two empty lines between groups.
  const group = (): void => void lines.push("", "");

  lines.push(`<title inertia>${escapeHtml(data.title)}</title>`);
  if (data.description !== "") meta("name", "description", data.description);
  const keywords = data.keywords.join(", ");
  if (keywords !== "") meta("name", "keywords", keywords);
  lines.push(`<link head-key="canonical" rel="canonical" href="${escapeHtml(data.canonical)}">`);
  meta("name", "robots", data.robots);
  if (filled(data.themeColor)) lines.push(`<meta name="theme-color" content="${escapeHtml(data.themeColor)}">`);

  group();
  meta("property", "og:type", data.type);
  meta("property", "og:site_name", data.siteName);
  meta("property", "og:title", data.title);
  if (data.description !== "") meta("property", "og:description", data.description);
  meta("property", "og:url", data.canonical);
  if (filled(data.image)) {
    meta("property", "og:image", data.image);
    if (filled(data.imageAlt)) meta("property", "og:image:alt", data.imageAlt);
    if (data.imageWidth) meta("property", "og:image:width", data.imageWidth);
    if (data.imageHeight) meta("property", "og:image:height", data.imageHeight);
    if (filled(data.imageType)) meta("property", "og:image:type", data.imageType);
  }
  meta("property", "og:locale", data.locale);

  group();
  meta("name", "twitter:card", data.twitterCard);
  if (filled(data.twitterSite)) meta("name", "twitter:site", data.twitterSite);
  meta("name", "twitter:title", data.title);
  if (data.description !== "") meta("name", "twitter:description", data.description);
  if (filled(data.image)) {
    meta("name", "twitter:image", data.image);
    if (filled(data.imageAlt)) meta("name", "twitter:image:alt", data.imageAlt);
  }

  group();
  if (options.llmsTxtUrl !== undefined && options.llmsTxtUrl !== null) {
    lines.push(
      `<link rel="alternate" type="text/markdown" title="llms.txt" href="${escapeHtml(options.llmsTxtUrl)}">`,
    );
  }

  group();
  const nonce = filled(options.nonce) ? ` nonce="${escapeHtml(options.nonce)}"` : "";
  for (const node of data.jsonLd) {
    const json = encodeJsonLd(node);
    // An empty script is what crawlers report as broken; `lintSeo` names the node instead.
    if (json !== null) lines.push(`<script type="application/ld+json"${nonce}>${json}</script>`);
  }

  return `${lines.join("\n")}\n`;
}
