// Break one rule of the port at a time; the suite must notice every one. The
// reference tests passed as soon as the port was complete, and a check never
// seen to fail cannot be told apart from one that cannot. Each file is restored
// in a `finally`. Exits 1 if a mutation survives.
//
//   node tests/sabotage.mjs
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const src = (name) => fileURLToPath(new URL(`../src/${name}`, import.meta.url));

const MUTATIONS = [
  ["ampersand not escaped", "text.ts", '.replace(/&/g, "&amp;")', ""],
  ["quote not escaped in HTML", "text.ts", '.replace(/"/g, "&quot;").replace(/\'/g', ".replace(/'/g"],
  ["apostrophe as &#39;", "text.ts", "&#039;", "&#39;"],
  ["quote not escaped in XML attributes", "text.ts", 'return escapeXmlText(value).replace(/"/g, "&quot;");', "return escapeXmlText(value);"],
  ["half surrogates kept", "text.ts", ".replace(LONE_SURROGATE, REPLACEMENT)", ""],
  ["HTTPS:// counted as absolute", "text.ts", "return url.startsWith(\"http://\")", "return url.toLowerCase().startsWith(\"https://\") || url.startsWith(\"http://\")"],
  ["pattern suffix overlaps prefix", "text.ts", "value.length < first.length + last.length ||", ""],
  ["fragment kept in the canonical", "text.ts", "url.search(/[?#]/)", "url.search(/[?]/)"],
  ["bad UTF-8 tolerated", "text.ts", "fatal: true", "fatal: false"],
  ["script can be closed", "json-ld.ts", "`[<>${", "`[${"],
  ["line separators raw", "json-ld.ts", "0x2028, 0x2029", "0x2028"],
  ["empty string dropped from a node", "json-ld.ts", "value !== undefined && value !== null)", "value)"],
  ["infinity printed as null", "json-ld.ts", "|| !finite", ""],
  ["group spacing", "head.ts", 'lines.push("", "")', 'lines.push("")'],
  ["zero counted as filled", "head.ts", 'value !== "" && value !== "0"', 'value !== ""'],
  ["nonce not escaped", "head.ts", "escapeHtml(options.nonce)", "options.nonce"],
  ["jsonLd replaces instead of adding", "fancy-seo.ts", "[...list(base.jsonLd), ...list(payload.jsonLd)]", "list(payload.jsonLd)"],
  ["route wins over the page", "fancy-seo.ts", "if (context.seo) data = layer(data, context.seo);", "if (context.seo) data = layer(layer({}, context.seo), data);"],
  ["noindex false ignored", "fancy-seo.ts", "data.noindex ?? this", "data.noindex || this"],
  ["disallow list ignored", "fancy-seo.ts", "!isDisallowed(url.loc, disallow)", "true"],
  ["returned list accepted", "fancy-seo.ts", "&& isIterable(returned)", "&& false"],
  ["sibling of a disallowed path hidden", "url-path.ts", "path.startsWith(`${prefix}/`)", "path.startsWith(prefix)"],
  ["port bound", "url-path.ts", "> 65535) return null;\n      hasPort", "> 99999) return null;\n      hasPort"],
  ["control characters kept in a path", "url-path.ts", '.replace(/[\\x00-\\x1f\\x7f]/g, "_")', ""],
  ["length in UTF-16 units", "lint.ts", "[...text].length", "text.length"],
  ["lastmod unescaped", "sitemap.ts", "escapeXmlText(url.lastmod)", "url.lastmod"],
];

let survivors = 0;
for (const [label, file, from, to] of MUTATIONS) {
  const path = src(file);
  const original = readFileSync(path);
  const text = original.toString("utf8");
  if (!text.includes(from)) {
    console.log(`BROKEN SWEEP  ${label}: pattern not found in ${file}`);
    survivors++;
    continue;
  }
  let status;
  try {
    writeFileSync(path, text.replace(from, () => to));
    status = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--bail=1"], {
      cwd: root,
      stdio: "ignore",
      timeout: 60_000,
    }).status;
  } finally {
    writeFileSync(path, original);
  }
  if (status === 0) {
    console.log(`SURVIVED      ${label}`);
    survivors++;
  } else {
    console.log(`killed        ${label}`);
  }
}
console.log(`${MUTATIONS.length - survivors}/${MUTATIONS.length} mutations killed`);
process.exit(survivors ? 1 : 0);
