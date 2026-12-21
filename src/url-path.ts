import { trimEndSlashes } from "./text.js";

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= "0" && c <= "9";

/**
 * The path of a URL as the PHP package's `parse_url` reads it, or "/" when there
 * is none. The sitemap's leak guard compares this with the disallow list, so the
 * two languages must see the same path in the same string, malformed ones
 * included; `new URL()` would normalise some and throw on others.
 */
export function urlPath(url: string): string {
  const path = parse(url);
  // PHP: `parse_url(...) ?: "/"`, and "0" is falsy there.
  return path === null || path === "" || path === "0" ? "/" : path.replace(/[\x00-\x1f\x7f]/g, "_");
}

/** True when `loc` is a path in `disallow`, or below one. */
export function isDisallowed(loc: string, disallow: readonly string[]): boolean {
  const path = urlPath(loc);
  return disallow.some((rule) => {
    const prefix = trimEndSlashes(rule);
    return prefix !== "" && (path === prefix || path.startsWith(`${prefix}/`));
  });
}

/** A port of `php_url_parse_ex2`, keeping only what decides the path. */
function parse(url: string): string | null {
  let s = 0;
  let hasPort = false;
  const colon = url.indexOf(":");
  const network = (at: number): boolean => url[at] === "/" && url[at + 1] === "/";

  if (colon > 0) {
    const scheme = url.slice(0, colon);
    if (/[^a-z0-9+.-]/i.test(scheme)) {
      const stop = url.search(/[?#]/);
      if (colon + 1 < url.length && (stop === -1 || colon < stop)) {
        const port = portAfter(colon);
        if (port === null) return null;
        if (port === "path") return tail(0);
        s = port;
      } else if (network(0)) {
        s = 2;
      } else {
        return tail(0);
      }
    } else if (colon + 1 === url.length) {
      return null;
    } else if (url[colon + 1] !== "/") {
      // `a.com:80` is a host and a port; `mailto:x` is a scheme and a path.
      let p = colon + 1;
      while (p < url.length && p - colon < 7 && isDigit(url[p])) p++;
      if ((p === url.length || url[p] === "/") && p - colon < 7) {
        const port = portAfter(colon);
        if (port === null) return null;
        if (port === "path") return tail(0);
        s = port;
      } else {
        return tail(colon + 1);
      }
    } else if (url[colon + 2] === "/") {
      s = colon + 3;
      if (scheme.toLowerCase() === "file" && url[s] === "/") {
        return tail(url[colon + 5] === ":" ? colon + 4 : s);
      }
    } else {
      return tail(colon + 1);
    }
  } else if (colon === 0) {
    const port = portAfter(0);
    if (port === null) return null;
    if (port === "path") return tail(0);
    s = port;
  } else if (network(0)) {
    s = 2;
  } else {
    return tail(0);
  }

  return host();

  /** After a colon that may start a port: where the host starts, "path" for no host, null for malformed. */
  function portAfter(at: number): number | "path" | null {
    let pp = at + 1;
    while (pp < url.length && pp - at - 1 < 6 && isDigit(url[pp])) pp++;
    const digits = pp - at - 1;
    if (digits > 0 && digits < 6 && (pp === url.length || url[pp] === "/")) {
      if (Number(url.slice(at + 1, pp)) > 65535) return null;
      hasPort = true;
      return network(0) ? 2 : 0;
    }
    if (digits === 0 && pp === url.length) return null;
    return network(0) ? 2 : "path";
  }

  function host(): string | null {
    const stop = url.slice(s).search(/[/?#]/);
    const end = stop === -1 ? url.length : s + stop;
    const authority = url.slice(s, end);
    const name = authority.slice(authority.lastIndexOf("@") + 1);
    const at = name.startsWith("[") && authority.endsWith("]") ? -1 : name.lastIndexOf(":");
    if (at !== -1 && !hasPort) {
      const port = name.slice(at + 1);
      // Five bytes at most, read by strtol: spaces and a sign first, then digits.
      if (new TextEncoder().encode(port).length > 5) return null;
      if (port !== "") {
        const number = /^[ \t-\r]*([+-]?\d+)/.exec(port);
        if (!number || Number(number[1]) < 0 || Number(number[1]) > 65535) return null;
      }
    }
    if ((at === -1 ? name : name.slice(0, at)) === "") return null;
    return end === url.length ? "" : tail(end);
  }

  function tail(from: number): string {
    const rest = url.slice(from);
    const stop = rest.search(/[?#]/);
    return stop === -1 ? rest : rest.slice(0, stop);
  }
}
