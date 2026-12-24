# Changelog

All notable changes to `@particle-academy/fancy-seo` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

**Pre-1.0, breaking changes land in MINOR releases.** Read those entries before
upgrading.

## [Unreleased]

### Changed

- **Docs:** the README and `AGENTS.md` say this package is on the Fancy MCP catalog
  server, which it now is, and no longer say it is missing from npm. No code
  changed; nothing to do.
- Tests: `tests/fixtures/php-reference.json` is regenerated from fancy-seo after
  its post-0.7.0 fixes, which now escape `"` in the JUnit report and link to
  `/llms.txt` only when something serves it. The JUnit comparison drops its
  `&quot;` allowance, and the reference builder sets PHP's new `llms_link` from a
  row's `llmsTxt`. `CONTRIBUTING.md` lists the four behaviours the two packages
  now share. No change to this package's code or output; nothing to do.

## [0.1.0] - 2026-12-21

First release: the TypeScript mirror of the PHP `particle-academy/fancy-seo` 0.7.0,
for any server that works with strings or the Fetch API.

### Added

- **`FancySeo`**: site defaults, per-route payloads, resolvers for every request
  and a page's own values, resolved by `forRequest()` and printed by `head()`:
  title, description, canonical, robots, Open Graph, Twitter card, JSON-LD.
  Resolvers may be async. One instance serves every request.
- **JSON-LD builders** with the names and inputs of
  `@particle-academy/fancy-inertia/seo`: `website`, `organization`,
  `softwareApplication`, `softwareSourceCode`, `article`, `breadcrumbList`,
  `faqPage`, `howTo`, `collectionPage`.
- **A sitemap** from registered providers, which never lists a path in `disallow`.
- **Markdown mirrors** of pages at `/{path}.md`, and `handle(request)` to serve them
  and the sitemap.
- **`validate()`**, `lintSeo()` and `junitReport()` to check pages in CI.
- The suite holds the output to `tests/fixtures/php-reference.json`, printed by the
  PHP package. The few deliberate differences are listed in `CONTRIBUTING.md`.

`robots.txt`, `llms.txt`, `security.txt` and `humans.txt` are not part of this
package: use `@particle-academy/fancy-x-files`.
