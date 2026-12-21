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
`source.version` says which release it came from.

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

- `lastmod`, `changefreq` and `priority` are escaped in the sitemap. PHP prints
  them as given.
- `"` is escaped in the JUnit report's attributes. PHP leaves it, which is not
  well-formed XML.
- A JSON-LD node with no JSON form prints nothing. PHP prints an empty script.
- `/.md` is the front page's Markdown. PHP answers it with a 500.
- One JSON-LD node may be given without a list. PHP spreads its members into
  separate scripts.
- `disallow` starts empty. PHP starts with `/admin`, `/login` and `/logout`.
- `/llms.txt` is linked only with `llmsTxt: true`, because this package does not
  serve the file. PHP links to it by default.
- `handle()` leaves `/sitemap.xml` alone until a provider is registered. PHP serves
  an empty sitemap.

A number in a JSON-LD node is printed as JavaScript prints it, so `1e25` is `1e+25`
here and `1.0e+25` in PHP: the same number, not the same bytes.

## Changelog

Update `CHANGELOG.md` in the same commit as the change.
