# Contributing to @particle-academy/fancy-seo

Notes for anyone, human or agent, working ON this package's code. How to USE the
package is in [AGENTS.md](./AGENTS.md); what it is, is in [README.md](./README.md).
`CLAUDE.md` is a symlink to this file, so Claude Code reads these notes when it
works in this repo.

The Node leg of `fancy-seo`. The PHP package is the reference. Process rules live
in the envelope's `RULES.md`, not here.

## Where things are

- `src/fancy-seo.ts`: `FancySeo`, the layers, `handle()`, `validate()`.
- `src/head.ts`: `renderHead`, the port of the PHP package's Blade view.
- `src/json-ld.ts`: the builders, and `encodeJsonLd`.
- `src/sitemap.ts`, `src/url-path.ts`: the sitemap and its leak guard. `urlPath` is
  a port of PHP's `parse_url`, path only.
- `src/lint.ts`: the checks and the JUnit report.
- `src/text.ts`: escaping, slashes, patterns, percent-decoding.

## Tests

```bash
npm test                    # vitest
npm run lint                # tsc
npm run build
node tests/sabotage.mjs     # breaks one rule at a time; every one must be noticed
```

`tests/fixtures/php-reference.json` is what the PHP package printed for a broad set
of inputs, hostile ones included. Regenerate it with a `fancy-seo` checkout that
has its `vendor` directory:

```bash
php scripts/build-php-reference.php ../fancy-seo
```

**Never edit the fixture, and never copy an expected value from this port's
output.** When PHP changes: regenerate, see the tests fail, then change the port.
No PHP runs in CI here, so nothing reports that the fixture is behind; its
`source.version` says which release it came from. It reads the newest RELEASED
heading of fancy-seo's `CHANGELOG.md`, so a fixture built from unreleased
commits still says the last release (now: 0.7.0 plus the fixes after it).

## Invariants a change must keep

- **Zero runtime dependencies and no Node built-ins** (`platform: "neutral"`).
- **Nothing about a request on the instance.** PHP builds a `FancySeo` per request
  and has a `for()` setter; here one instance serves everyone, so a page's values
  are an argument.
- **Every value is escaped at the point it is printed**, and `encodeJsonLd` leaves
  no `<` or `>` anywhere, keys included.
- **Linear time on every string.** Slashes are trimmed by scan and patterns are
  matched without a regex.
- **The names are shared.** Payload members and builder inputs are those of
  `@particle-academy/fancy-inertia/seo`; sitemap members are those of
  `@particle-academy/fancy-x-files`. Do not add a second name for one of them.
- **`robots.txt`, `llms.txt`, `security.txt` and `humans.txt` stay in
  `fancy-x-files`.**

## Where the port differs from PHP on purpose

`tests/behaviour.test.ts` pins each of these.

- `disallow` starts empty. PHP starts with `/admin`, `/login` and `/logout`.
- `/llms.txt` is linked only with `llmsTxt: true`, because this package does not
  serve the file. PHP links to it when a route serves it (its own, once
  `FancySeo::llms()` has a builder, or the host's), or when `llms_link` is true.
  The reference builder sets `llms_link` from a row's `llmsTxt`, so the two print
  the same link.
- `handle()` leaves `/sitemap.xml` alone until a provider is registered. PHP serves
  an empty sitemap.
- One JSON-LD node may be given without a list, in both. Here any value that is
  not an array is one node; PHP reads an associative array as one node only when
  it has a JSON-LD `@` key (`@type`, `@context`, ...), and as a keyed list of
  nodes otherwise, since a PHP array is both.

These differed in fancy-seo 0.7.0 and are the same in both since its unreleased
fixes (commits after `cd94934`): `lastmod`, `changefreq` and `priority` are
escaped in the sitemap; `"` is escaped in the JUnit report's attributes; a
JSON-LD node with no JSON form prints nothing; `/.md` is the front page's
Markdown. The JUnit report is now compared byte for byte, with no `&quot;`
allowance.

A number in a JSON-LD node is printed as JavaScript prints it, so `1e25` is `1e+25`
here and `1.0e+25` in PHP: the same number, not the same bytes.

## Changelog

Update `CHANGELOG.md` in the same commit as the change.
