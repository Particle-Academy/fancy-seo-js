/**
 * schema.org JSON-LD builders: the same names and inputs as
 * `@particle-academy/fancy-inertia/seo`, printing the same nodes as the PHP
 * package's `FancySeo\JsonLd`. An optional member that is absent or null is
 * left out; an empty string is a value and is kept.
 */
const CONTEXT = "https://schema.org";

export type JsonLd = Record<string, unknown> & { "@context": string; "@type": string };

type Optional<T> = T | null | undefined;

function node(type: string, members: Record<string, unknown>): JsonLd {
  return { "@context": CONTEXT, "@type": type, ...present(members) };
}

function present(members: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(members).filter(([, value]) => value !== undefined && value !== null));
}

/** The site itself, optionally with a search action (`https://example.com/search?q={search_term_string}`). */
export function website(input: {
  name: string;
  url: string;
  description?: Optional<string>;
  searchUrlTemplate?: Optional<string>;
}): JsonLd {
  const template = input.searchUrlTemplate ?? null;
  return node("WebSite", {
    name: input.name,
    url: input.url,
    description: input.description,
    potentialAction: template === null ? null : {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: template },
      "query-input": "required name=search_term_string",
    },
  });
}

export function organization(input: {
  name: string;
  url: string;
  logo?: Optional<string>;
  sameAs?: Optional<string[]>;
}): JsonLd {
  return node("Organization", {
    name: input.name,
    url: input.url,
    logo: input.logo,
    sameAs: input.sameAs?.length ? input.sameAs : null,
  });
}

/** An app or tool. A `price` adds an offer (`"0"` for free), in USD unless `priceCurrency` says otherwise. */
export function softwareApplication(input: {
  name: string;
  url: string;
  description?: Optional<string>;
  applicationCategory?: Optional<string>;
  operatingSystem?: Optional<string>;
  softwareVersion?: Optional<string>;
  price?: Optional<string | number>;
  priceCurrency?: Optional<string>;
}): JsonLd {
  const price = input.price ?? null;
  return node("SoftwareApplication", {
    name: input.name,
    url: input.url,
    description: input.description,
    applicationCategory: input.applicationCategory,
    operatingSystem: input.operatingSystem,
    softwareVersion: input.softwareVersion,
    offers: price === null ? null : {
      "@type": "Offer",
      price: String(price),
      priceCurrency: input.priceCurrency ?? "USD",
    },
  });
}

export function softwareSourceCode(input: {
  name: string;
  url: string;
  codeRepository: string;
  programmingLanguage?: Optional<string>;
  description?: Optional<string>;
  license?: Optional<string>;
}): JsonLd {
  return node("SoftwareSourceCode", {
    name: input.name,
    url: input.url,
    codeRepository: input.codeRepository,
    programmingLanguage: input.programmingLanguage,
    description: input.description,
    license: input.license,
  });
}

export function article(input: {
  headline: string;
  url: string;
  description?: Optional<string>;
  image?: Optional<string>;
  datePublished?: Optional<string>;
  dateModified?: Optional<string>;
  authorName?: Optional<string>;
}): JsonLd {
  const author = input.authorName ?? null;
  return node("Article", {
    headline: input.headline,
    url: input.url,
    description: input.description,
    image: input.image,
    datePublished: input.datePublished,
    dateModified: input.dateModified,
    author: author === null ? null : { "@type": "Person", name: author },
  });
}

/** An ordered trail; positions come from the order. */
export function breadcrumbList(items: Array<{ name: string; url: string }>): JsonLd {
  return node("BreadcrumbList", {
    itemListElement: items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: item.url,
    })),
  });
}

/** Only for a page whose visible content is these questions and answers. */
export function faqPage(items: Array<{ question: string; answer: string }>): JsonLd {
  return node("FAQPage", {
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  });
}

/** Only for a page whose visible content is these ordered steps. */
export function howTo(input: {
  name: string;
  steps: Array<{ name: string; text: string; url?: Optional<string>; image?: Optional<string> }>;
  description?: Optional<string>;
}): JsonLd {
  return node("HowTo", {
    name: input.name,
    description: input.description,
    step: input.steps.map((step, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: step.name,
      text: step.text,
      ...present({ url: step.url, image: step.image }),
    })),
  });
}

export function collectionPage(input: { name: string; url: string; description?: Optional<string> }): JsonLd {
  return node("CollectionPage", { name: input.name, url: input.url, description: input.description });
}

/** What JSON allows and a script element does not: angle brackets and the two line separators. */
const UNSAFE = new RegExp(`[<>${String.fromCharCode(0x2028, 0x2029)}]`, "g");

/**
 * A node as the text of a `<script type="application/ld+json">`. No `<` or `>`
 * survives, in a value or in a key, so nothing in the data can close the script
 * or open a comment in it. Null when the value has no JSON form: a cycle, a
 * BigInt, or a number that is not finite.
 */
export function encodeJsonLd(value: unknown): string | null {
  let finite = true;
  try {
    const json = JSON.stringify(value, (_key, member: unknown) => {
      if (typeof member === "number" && !Number.isFinite(member)) finite = false;
      return member;
    }) as string | undefined;
    if (json === undefined || !finite) return null;
    return json.replace(UNSAFE, (c) => `\\u${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);
  } catch {
    return null;
  }
}
