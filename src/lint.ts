import type { SeoData } from "./head.js";
import { encodeJsonLd } from "./json-ld.js";
import { escapeXmlAttribute, isAbsolute } from "./text.js";

const TITLE = { min: 10, max: 60 };
const DESCRIPTION = { min: 50, max: 160 };

export type Severity = "error" | "warning";

export interface Finding {
  route: string;
  /** Empty for a finding about several pages at once, such as a shared title. */
  uri: string;
  severity: Severity;
  message: string;
}

export interface ValidationReport {
  /** False when there is an error, or in strict mode a warning. */
  ok: boolean;
  findings: Finding[];
  summary: { errors: number; warnings: number };
}

/** Characters as a reader counts code points, not UTF-16 units. */
const length = (text: string): number => [...text].length;

/** What is wrong with one page's resolved SEO. */
export function lintSeo(data: SeoData): Array<{ severity: Severity; message: string }> {
  const out: Array<{ severity: Severity; message: string }> = [];
  const error = (message: string): void => void out.push({ severity: "error", message });
  const warn = (message: string): void => void out.push({ severity: "warning", message });

  if (data.title === "") {
    error("Missing <title>");
  } else {
    const n = length(data.title);
    if (n > TITLE.max) warn(`Title is ${n} chars (over ${TITLE.max} — may truncate in SERPs)`);
    else if (n < TITLE.min) warn(`Title is only ${n} chars (under ${TITLE.min})`);
  }

  if (data.description === "") {
    if (!data.robots.includes("noindex")) warn("Missing meta description");
  } else {
    const n = length(data.description);
    if (n > DESCRIPTION.max) warn(`Description is ${n} chars (over ${DESCRIPTION.max})`);
    else if (n < DESCRIPTION.min) warn(`Description is only ${n} chars (under ${DESCRIPTION.min})`);
  }

  if (data.canonical === "") error("Missing canonical URL");
  else if (!isAbsolute(data.canonical)) error(`Canonical is not absolute: ${data.canonical}`);

  data.jsonLd.forEach((value, i) => {
    const node = (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
    const context = node["@context"] ?? null;
    const type = node["@type"] ?? null;
    if (context === null || type === null) {
      error(`JSON-LD node #${i} is missing @context or @type`);
    } else if (encodeJsonLd(node) === null) {
      error(`JSON-LD node #${i} (@type ${String(type)}) is not JSON-serialisable`);
    }
  });

  return out;
}

/** The findings as a JUnit document, for a CI that shows test reports. */
export function junitReport(findings: readonly Finding[]): string {
  const cases = findings.map((f) => {
    const tag = f.severity === "error" ? "failure" : "warning";
    return (
      `    <testcase name="${escapeXmlAttribute(`${f.route} ${f.message}`)}">` +
      `<${tag} message="${escapeXmlAttribute(f.message)}" /></testcase>\n`
    );
  });
  const failures = findings.filter((f) => f.severity === "error").length;
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    `<testsuite name="fancy-seo" tests="${findings.length}" failures="${failures}">\n${cases.join("")}</testsuite>`
  );
}
