/**
 * Text handling for values this package did not author: page titles, URLs and
 * request targets. Every function here runs in linear time, and the escaping
 * ones are what keeps a hostile title out of the markup.
 */

/** Half of a surrogate pair on its own: not text, and not encodable as UTF-8. */
const LONE_SURROGATE = /\p{Surrogate}/gu;
const REPLACEMENT = String.fromCharCode(0xfffd);

/** For an HTML element or a quoted attribute. `&` is always escaped, entities included. */
export function escapeHtml(value: string): string {
  return escapeXmlText(value).replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

/** For the text of an XML element. Quotes stay as they are; never use it in an attribute. */
export function escapeXmlText(value: string): string {
  return value
    .replace(LONE_SURROGATE, REPLACEMENT)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** For a double-quoted XML attribute. */
export function escapeXmlAttribute(value: string): string {
  return escapeXmlText(value).replace(/"/g, "&quot;");
}

/** Slashes off the end, by scan: a `/+$` regex is quadratic on a string of slashes. */
export function trimEndSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === "/") end--;
  return value.slice(0, end);
}

export function trimStartSlashes(value: string): string {
  let start = 0;
  while (value[start] === "/") start++;
  return value.slice(start);
}

/** An `http://` or `https://` URL, in lower case, as the rest of the package treats it. */
export function isAbsolute(url: string): boolean {
  return url.startsWith("http://") || url.startsWith("https://");
}

/** `*` matches any run of characters; everything else is literal and case-sensitive. */
export function matchesPattern(pattern: string, value: string): boolean {
  const parts = pattern.split("*");
  const first = parts[0]!;
  if (parts.length === 1) return value === pattern;
  const last = parts[parts.length - 1]!;
  if (!value.startsWith(first) || value.length < first.length + last.length || !value.endsWith(last)) return false;

  const end = value.length - last.length;
  let at = first.length;
  for (const part of parts.slice(1, -1)) {
    const found = value.indexOf(part, at);
    if (found === -1 || found + part.length > end) return false;
    at = found + part.length;
  }
  return true;
}

/** What a request says it wants: a URL, a path, or anything with a `url` (Fetch, Node). */
export type RequestLike = string | URL | { readonly url?: string | undefined };

/** The path of a request, as sent: no origin, no query, no fragment, no outer slashes. */
export function requestPath(request: RequestLike): string {
  const url = typeof request === "string" ? request : request instanceof URL ? request.href : (request.url ?? "");
  const end = url.search(/[?#]/);
  const target = end === -1 ? url : url.slice(0, end);
  const origin = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/i.exec(target);
  return trimEndSlashes(trimStartSlashes(origin ? target.slice(origin[0].length) : target));
}

/**
 * Percent-decoding that leaves a malformed escape alone, where
 * `decodeURIComponent` throws. Null when the bytes are not UTF-8.
 */
export function percentDecode(value: string): string | null {
  if (!value.includes("%")) return value;
  const bytes = new TextEncoder().encode(value);
  let length = 0;
  for (let i = 0; i < bytes.length; i++) {
    const high = bytes[i] === 0x25 ? hexDigit(bytes[i + 1]) : -1;
    const low = high === -1 ? -1 : hexDigit(bytes[i + 2]);
    if (low === -1) {
      bytes[length++] = bytes[i]!;
    } else {
      bytes[length++] = high * 16 + low;
      i += 2;
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes.subarray(0, length));
  } catch {
    return null;
  }
}

function hexDigit(byte: number | undefined): number {
  if (byte === undefined) return -1;
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  const letter = byte | 0x20;
  return letter >= 0x61 && letter <= 0x66 ? letter - 0x57 : -1;
}
