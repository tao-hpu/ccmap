# Changelog

All notable changes to **ccmap** are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/), and versions track the npm
package version (each release is tagged `vX.Y.Z` in git).

## [Unreleased]

## [0.6.0] — 2026-12-16

### Added

- Claude Cowork sessions from the Claude desktop app are counted, under Claude.
- Home page: README code for a badge, with a field for your name.
- Site icon for the hosted pages and for reports saved to disk.
- Report page: the badge's image URL, next to the Markdown and HTML versions.

### Changed

- Pages, cards and docs say "AI usage" instead of "AI coding". The numbers never
  depended on what the tokens were spent on.
- Report page: the README badge section is open and sits below the share panel.
  It was folded under the yearly heatmap. It starts on the city design.

### Fixed

- The Chinese home page's documentation link pointed to a branch that does not exist.

## [0.5.0] — 2026-12-16

### Added

- Share cards in three designs (`skyline`, `mosaic`, `receipt`), each wide
  (1200×630) and portrait (1080×1440).
- `ccmap card` saves a card locally as PNG or SVG. Nothing is uploaded.
- `--period` for `scan`, `card` and `report`: `7d`, `30d`, `90d`, `year`, `all`
  or a calendar year. `scan --json` prints the numbers for scripts.
- Chinese: cards, reports and the home page, with counts in 万 and 亿. Pages follow
  the browser's language and have a switch, `?lang=` overrides it, and `card` and
  `report` take `--lang en|zh`. Chinese reports can also post to Weibo.
- Report page: the skyline is a 3D model. It turns by itself, can be dragged or
  turned with the arrow keys, and has a pause button. It starts paused when the
  system asks for reduced motion; without JavaScript the still image shows.
- Report page: share panel (download, copy, system share, post on X), period
  switch, light/dark switch, and a chart of which models ran in which weeks.
- `?card=`, `?shape=` and `?period=` on `/u/:user`, `.svg` and `.png`.
- Chinese pages, cards and badges show costs in yuan, converted from US list prices
  at a fixed rate (6.7, stated on the report and the receipt). English stays in USD.
- Share cards say what ccmap is and invite the reader to make their own.
- Badges: a city design (`style=city`), Chinese (`lang=zh`), and `--style` and
  `--lang` on `ccmap render`.
- Home page with sample cards, and a page for names that have no report yet.
- Themes `thermal` and `thermal-light`.
- Two ranks above Singularity: Event Horizon (32B tokens) and Big Bang (128B).

### Changed

- Reports and share cards use the `thermal` theme unless another is set. Badges
  keep `claude` as their default, except as noted below. Earlier versions saved `claude` in every config
  file, so for reports and cards a saved `claude` counts as not set; pass
  `--theme claude` to get it.
- Rank icons are drawn as blocks of cubes instead of flat pixels, on reports and
  share cards. On a report the current rank makes one turn when it comes into view
  (not with reduced motion) and can be dragged.
- The rank moved to the top of reports and share cards.
- Badge links that name a `style` or `lang` default to the `thermal` theme. Links
  without either keep `claude`.
- The Node server answers `HEAD` requests, and sends `no-store` on localhost.
- Servers keep 1,500 days per user, up from 400, so past calendar years stay whole.
- `push` uploads token counts per model per day. Before, model counts were
  uploaded as a total only. Cards for a period need this.
- Badges have a new header: total, cost and streak on the left, name on the right.
  Text is drawn as outlines, so it looks the same everywhere. Heatmap badges are
  13 px taller; existing URLs and themes still work. `metric=cost` leads with the cost.
- Animated badges stay still when the system asks for reduced motion.

### Fixed

- Share images no longer depend on fonts installed on the server. On a host
  without them the PNG had no text at all.
- "Longest streak" counted active days without checking for gaps between them.
- "Last 30 days" used the last 30 active days, not the last 30 calendar days.
- DeepSeek Harness: v4 session logs are read. They were skipped with a warning.
- Uploaded counts and dates are validated before they reach a page or a badge.

### Removed

- The "words written" comparison. Most tokens are cache reads, not output.

## [0.4.6] — 2026-12-14

### Changed

- Prices checked against the official pages on 2026-12-14.
- Codex: added `gpt-6.3-astra` ($8 input / $0.40 cached input / $10 cache
  write / $40 output). It previously took the generic fallback (input $3 → $8,
  cached input $0.30 → $0.40, cache write $3.75 → $10, output $15 → $40).
- Claude, Grok and DeepSeek prices are unchanged.

## [0.4.5] — 2026-12-07

### Changed

- Prices checked against the official pages on 2026-12-07.
- Codex: updated `gpt-5.6-sol` (input $4 → $5, cached input $0.40 → $0.50,
  cache write $5 → $6.25, output $20 → $30).
- Claude, Grok and DeepSeek prices are unchanged.

## [0.4.4] — 2026-11-30

### Changed

- Prices checked against the official pages on 2026-11-30.
- Claude: added Fable 5.2 / Mythos 5.2 ($8 input / $0.20 cache read / $10 and
  $16 cache write for 5 minutes and 1 hour / $40 output). They previously took
  the Fable 5.1 rate (input $10 → $8, cache read $0.25 → $0.20, 5-minute cache
  write $12.50 → $10, 1-hour cache write $20 → $16, output $50 → $40).
- Codex: added `gpt-6.2-astra` ($8 input / $0.40 cached input / $10 cache
  write / $40 output). It previously used the generic $3/$15 fallback
  (input $3 → $8, cached input $0.30 → $0.40, cache write $3.75 → $10,
  output $15 → $40).
- Codex: added `gpt-6.2-sol` ($2 input / $0.10 cached input / $2.50 cache
  write / $10 output). It previously used the generic $3/$15 fallback
  (input $3 → $2, cached input $0.30 → $0.10, cache write $3.75 → $2.50,
  output $15 → $10).
- Grok and DeepSeek prices are unchanged.

## [0.4.3] — 2026-11-02

### Changed

- Prices checked against the official pages on 2026-11-02.
- Codex: added `gpt-6.1-terra` ($1 input / $0.05 cached input / $1.25 cache
  write / $5 output). It previously used the generic $3/$15 fallback
  (input $3 → $1, cached input $0.30 → $0.05, cache write $3.75 → $1.25,
  output $15 → $5).
- Claude, Grok and DeepSeek prices are unchanged.

## [0.4.2] — 2026-10-12

### Changed

- Prices checked against the official pages on 2026-10-12.
- Claude Sonnet 5.5: cache read $0.20 → $0.10 (it previously took the Sonnet 5
  rate). Input, output and cache-write prices are unchanged.
- Claude Haiku 5.5: input $1 → $0.10, output $5 → $0.50, 5m cache write
  $1.25 → $0.125, 1h cache write $2 → $0.20, cache read $0.10 → $0.01 (it
  previously took the Haiku 4.5 rate). These are the rates for prompts up to
  100K tokens; the higher rate for longer prompts is not applied.
- OpenAI/Codex, Grok and DeepSeek prices are unchanged.

## [0.4.1] — 2026-10-06

### Changed

- Prices checked against the official pages on 2026-10-06.
- Codex: added `gpt-6.1-sol` ($2 input / $0.10 cached input / $2.50 cache
  write / $10 output), `gpt-6-sol` ($2 / $0.20 / $2.50 / $10) and `gpt-6-luna`
  ($0.10 / $0.01 / $0.125 / $0.50). They previously used the generic $3/$15
  fallback.
- Grok: `grok-4.6` output $10 → $6; `grok-4.5` input $5 → $2, cached input
  $1.25 → $0.30, output $25 → $6; added `grok-4.7` ($2 / $0.50 / $6). These
  rates apply only to turns the Grok CLI logged without a billed cost.

## [0.4.0] — 2026-10-06

### Changed

- **Claude models are priced per version.** The built-in table used one price
  per family, which no longer holds: Opus 5.5 ($4/$20), Sonnet 5 and 5.5
  ($2/$10) and the Fable/Mythos 5.1 cache-read rate ($0.25) differed from the
  family price. Prices now follow every Claude version on the official pricing
  page (checked 2026-10-06). A model id is parsed into family and version and
  takes the nearest listed version at or below it; a version released after
  this table takes the newest rate of its family. Dotted (`claude-opus-4.1`),
  `@`-dated (`claude-opus-4@20250514`) and provider-prefixed ids resolve the
  same way as the hyphenated form.
- Retired Opus 4.1 and Opus 4 are now priced at $15/$75 (previously the $5/$25
  family rate), and Claude Haiku 3.5 at $0.80/$4. Other Claude 3 models are not
  on the current price page and keep the generic $3/$15 fallback.
- Cost estimates drop for most recent Claude usage; on one 30-day sample of
  Opus 5 / Opus 5.5 / Fable 5.1 logs the estimate fell by 28%. A day whose
  logs are all still on disk is re-priced on the next scan. A day that Claude
  Code has fully or partly pruned keeps the cost recorded in
  `~/.ccmap/history.json`, since the rollup stores no per-category token
  breakdown to re-price from.
- User `pricing` overrides keyed on a family (e.g. `claude-opus`) still take
  precedence over every built-in version entry.

## [0.3.0] — 2026-09-18

### Added

- **DeepSeek Harness is now a fourth source.** ccmap reads `$DSH_HOME/sessions`
  or `~/.dsh/sessions` (`session[.vN].jsonl[.zstd]`, v0–v3). Zstandard logs are
  decoded in-process; only the newest generation in a directory is counted;
  fork-inherited history is skipped. Uncached input, cache read/write and output
  are disjoint; reasoning tokens stay inside output. Official `deepseek-flash` /
  `deepseek-v4-pro` rates follow the 2026-09-17 peak/off-peak card; unknown
  models keep their tokens and mark the estimate as partial.
- Added `codex` as a theme shorthand across the CLI, hosted reports, badge
  URLs, and adaptive embeds; it resolves to `codex-light` for direct renders.
- Added `codex-dark` and `codex-light` across terminal output, local SVG and
  HTML, Node and Worker hosted reports/badges, Node social/portrait/badge cards,
  saved configuration, help, and the report selector.
- Adaptive README embeds selected from either Codex variant now pair
  `codex-dark` with `codex-light`.

### Changed

- Updated built-in Codex model prices, including separate cache-read and
  cache-write rates for GPT-5.6 models.
- The push payload gains optional `days[].deepseek`, `totals.bySource.deepseek`,
  and `unpricedTokens` (omitted when zero). Older clients and servers keep
  working; self-hosted servers need a redeploy to chart the new source.
- First runtime dependency: `fzstd@0.1.1`, used only by the Harness scanner.
  The badge server does not import it.

### Fixed

- User pricing overrides now take precedence over more specific built-in model
  keys, preserving broad rules such as a custom `gpt-5` price.
- API-only GPT-5 variants no longer inherit a similarly named Codex price when
  no custom pricing rule is configured.
- Node PNG routes now preserve the selected theme when an unavailable optional
  rasterizer redirects to the SVG badge.

Authentication fields, stored usage records, source-log access, and the privacy
boundary are unchanged: logs stay local, and pushes still carry only per-day
aggregates and model names.

## [0.2.0] — 2026-08-21

### Added
- **Grok is now a third source.** ccmap reads `~/.grok/sessions/**/updates.jsonl`
  and folds xAI's Grok CLI into the same heatmap, totals, model mix and engine
  split as Claude Code and Codex. Each user prompt closes with a `turn_completed`
  event carrying that prompt's full usage roll-up, so one line per prompt is the
  whole picture — and Grok sub-agents get their own session directory, so nothing
  is double-counted.
- **Grok cost comes from Grok.** The CLI reports what it billed per turn
  (`costUsdTicks`, in nano-USD), which covers backend search and tool calls a
  token table can't see, so ccmap uses that figure directly and only falls back
  to the price table for turns that logged tokens without a cost.
- **Per-file scan cache** (`~/.ccmap/scan-cache.json`). Grok session logs are an
  order of magnitude larger than Claude's — several GB is normal — so an
  unchanged log is replayed from its cached daily aggregate instead of re-read.
  A warm `ccmap scan` over ~6 GB of logs now runs in about a second.

### Fixed
- **The daily rollup no longer discards one engine's history to keep another's.**
  Merging live logs with the saved rollup picked the bigger *whole-day* record,
  so a day where Claude's transcripts had been pruned but Grok's survived kept
  the stored Claude figure and threw the Grok usage away. The merge now runs
  per engine. Records written before this version have no engine split stored;
  they are split on read (token counts from `bySource`, models by name, cost
  apportioned by token share) so old history merges correctly too.
- **Large session logs no longer break the scan.** Logs were read with
  `readFileSync`, which throws outright past V8's max string length — reachable
  with Grok, whose single-session logs can pass 900 MB. Scanning now streams,
  and filters on the raw buffer, which is also what makes it faster despite
  covering roughly five times more data.

- **`ccmap status` now catches a dead schedule.** The launchd/cron entry stores
  an absolute path to the copy of ccmap that created it; move or replace that
  copy and the daily push fails silently, leaving only a stack trace in
  `~/.ccmap/daemon.log`. `status` now checks the path still resolves and tells
  you to re-run `ccmap start`.

### Changed
- Report and badge derive the engine split from one shared source list, so the
  daily-volume chart, the donut and the badge tooltip all pick up a new engine
  at once. Chart colours are now assigned by engine size, giving the two engines
  you actually use the two most distinct steps of the theme palette; engines
  with no usage are left out of the charts entirely.
- The push payload gains `days[].grok` and `totals.bySource.grok`. Both are
  optional on the server side, so an older client keeps pushing successfully —
  but **self-hosted servers need a redeploy** to chart the new field.

## [0.1.16] — 2026-06-25

### Removed
- **Amplifier power** (shipped in 0.1.15) — reverted. A subscription tier/price
  can't be reliably detected from local logs, so the feature only worked with
  manual `config --plan` input, which undercut its value. Removed the report card,
  the `config --plan` option, and the `plans`/`planPrices` config fields. **The
  0.1.15 pricing corrections are retained** (Opus → $5/$25, Haiku → $1/$5, Fable 5
  $10/$50, and the 5-min/1-hour cache-write split).

## [0.1.15] — 2026-06-25

### Fixed
- **Cost estimate was significantly off for Claude.** The price table used legacy
  Opus rates (`$15/$75` per 1M) — current Opus 4.5–4.8 is `$5/$25`, so all Opus
  usage was billed **3× too high**. Haiku was on old 3.5 rates (`$0.80/$4` → `$1/$5`),
  and **Claude Fable 5 was missing entirely**, silently falling back to Sonnet rates
  instead of its actual `$10/$50`. All corrected.
- **Cache-write tier was mispriced.** Claude reports two cache-write TTLs — 5-minute
  (1.25× input) and 1-hour (2× input) — but every write was priced at the 5-minute
  rate. The parser now reads the `cache_creation.ephemeral_5m/1h` breakdown and
  prices each tier correctly (new `cw1h` field in the price table).

### Added
- **Amplifier power.** Tell ccmap your subscription with `ccmap config --plan <id>`
  (`claude-pro`, `claude-max-5`, `claude-max-20`, `codex-plus`, `codex-pro`,
  `codex-business`) and the report shows how much metered-API value your flat plan
  returns — the multiplier, monthly + lifetime savings, and a comparison across
  plans at your usage. Surfaces in both `ccmap scan` (terminal) and the report page.
- The amplifier appears on the hosted/pushed report too, but **only when a plan is
  explicitly set** — never the assumed local default — so plan info never leaves
  your machine unless you opt in.

## [0.1.14] — 2026-06-23

### Fixed
- **Mobile horizontal overflow on the report page.** The Activity heatmap (a fixed
  ~774px full-year SVG) and the weekday radar were emitted at fixed pixel widths
  and spilled off narrow screens. Both now scale to the card width
  (`max-width:100%`), the CTA install command no longer pushes the layout wide, and
  a small-screen guard tightens padding and stacks the rank card.
- **Models chart bar was getting crushed.** The model-name label and value columns
  were fixed at 200px/120px, leaving almost no room for the bar between them. The
  label now shrinks (with an ellipsis) and the value column is slimmer, so the bar
  itself gets the space — and stays readable on mobile.

### Changed
- **"Customize & share" is collapsed by default.** It's now a `<details>` panel —
  tap the header to expand the customizer, embed snippets, and share buttons — so
  the report leads with the stats instead of a wall of options.

## [0.1.13] — 2026-06-23

### Fixed
- **Portrait card logo lost its accent dot.** The `▪` in `cc▪map` is treated as
  emoji and stripped on the PNG raster path, so the downloaded card showed a flat
  white "ccmap". The dot is now drawn as a real accent-colored square, matching
  the HTML header's `cc▪map` exactly.

## [0.1.12] — 2026-06-23

### Changed
- **Redesigned the downloadable portrait card.** Now a slimmer 740×1280 (less
  empty space on the sides), **square corners** (no rounding on the export), a
  **smaller mascot**, the heatmap sized to fill the narrower width, and the QR
  given real breathing room above/below. The brand mark is now the boxed
  `cc▪map` logo, matching the HTML report's header.

## [0.1.11] — 2026-06-23

### Fixed
- **The share card never refreshed on X.** `og:image`/`twitter:image` pointed at a
  version-less `/u/<user>.png`, so X (and Slack, etc.) kept serving a long-cached
  old PNG even after the card design changed — which is why the heatmap appeared
  missing. The og:image now inherits the page's cache-bust tag and selected theme
  (`/u/<user>.png?theme=…&v=…`), so every fresh "Post on X" fetches a fresh card.
  A `CARD_REV` bump also drops stale caches for plain (un-busted) shares.

### Changed
- **Heatmap empty cells are lifted above the background** on the social/portrait
  cards, so a sparse year still reads as a recognizable grid at thumbnail size
  instead of disappearing into the dark card.

## [0.1.10] — 2026-06-23

### Fixed
- **X/social card was cropping off the heatmap.** `og:image:height` was declared
  as `539` while the card is actually `1200×630`, so X trusted the wrong ratio
  and sliced off the bottom (heatmap + footer). Now declared correctly — the full
  card, heatmap included, unfurls. (Re-share with a fresh link: X caches per-URL,
  and the in-report "Post on X" button already appends a cache-bust tag.)

### Changed
- **Badge defaults to no border and square corners.** The embed customizer's
  "hide border" checkbox is replaced by opt-in **border** and **rounded corners**
  toggles (both off by default); query params are now `?border=true` /
  `?rounded=true` (CLI: `--border` / `--rounded`). Bare badge URLs render clean
  and square out of the box.

## [0.1.9] — 2026-06-23

### Changed
- **Portrait/download card now defaults to 26 weeks** (a chunkier, fuller "recent
  half-year" strip) and honors the customizer's week selector — the download link
  passes `&weeks=`, so what you pick is what you get. The wide X/OG card stays
  full-year (it fills the landscape strip edge-to-edge).
- **Emoji → inline SVG icons.** The CTA rocket and the sticky "Get your own"
  lightning/arrow are now crisp SVG icons (plus a GitHub mark on the CTA button)
  instead of emoji, for consistent rendering across platforms.

### Added
- A **copy button** on the `npm i -g @tao-hpu/ccmap` command in the CTA.

## [0.1.8] — 2026-06-23

### Added
- **Scannable QR on the portrait share card.** The downloadable portrait PNG now
  embeds a crisp QR code (zero-dependency encoder, `src/qr.ts`) linking straight
  back to the live report — scan it from a phone to open the page. Verified
  end-to-end (jsQR decode of the rasterized PNG).

### Changed
- **Cleaner report UI.** Removed all drop-shadows / glow (buttons, tooltip,
  sticky pill) and the CTA gradient for a flat, calmer look. The "Post on X" and
  "Download" buttons now share one height and baseline so they line up exactly.
- The download button is **English-only** ("Download card", with a download
  glyph) — no more mixed-script label.

## [0.1.7] — 2026-06-23

### Added
- **Downloadable portrait share card** (1080×1350, heatmap included) for X /
  朋友圈 / stories — a "Download" button in the report; also at
  `/u/<user>.png?shape=portrait`.
- **"Get your own" CTA everywhere** — a persistent sticky button plus a prominent
  call-to-action section (GitHub button + `npm i -g` install) so a visitor can
  grab their own heatmap in one click.
- A big **"Post on X"** button; every share link now carries a fresh cache-bust
  tag so X always unfurls the latest card instead of a stale one.

## [0.1.6] — 2026-06-23

### Added
- **Tier ladder** in the report rank card — all six ranks shown as pixel sprites
  with their token thresholds; your current tier is highlighted, locked tiers
  dimmed, each hover shows "how far to go".

### Changed
- **Richer social card.** The `/u/<user>.png` OG image now also embeds your actual
  full-year heatmap plus a call-to-action footer (`npm i -g @tao-hpu/ccmap` ·
  ccmap.fim.ai · github). OG/Twitter title & description gained emoji, a per-tier
  badge, and a "see your own" prompt so the unfurl reads as an invite, not a label.

## [0.1.5] — 2026-06-23

### Changed
- The social/OG image (`/u/<user>.png`) is now a bespoke **tier-mascot card**: the
  user's pixel-art rank sprite as the hero, rank title, headline stats, and
  next-tier progress — far more shareable than the raw heatmap grid. The heatmap
  badge is still available at `/u/<user>.png?card=badge`.

## [0.1.4] — 2026-06-23

### Added
- `ccmap start` now registers an **OS-level scheduled job** (launchd on macOS,
  cron elsewhere) instead of holding a foreground loop — it survives logout/reboot
  with no terminal attached, and needs no `save`. New `ccmap stop` / `ccmap status`;
  `ccmap start --foreground` keeps the old attached loop for containers/debugging.
- **Social cards.** Report pages emit full Open Graph + Twitter Card tags, and the
  server gained a `/u/<user>.png` route (rasterized badge via resvg) so X/Twitter,
  Slack, etc. render a real preview image instead of a bare link.

### Fixed
- Social tags now use the reverse proxy's `https` origin (was `http://`).

## [0.1.3] — 2026-06-23

### Fixed
- `ccmap update` (and the `ccmap start` daily check) used Node's global `fetch`
  to read the registry, which ignores proxy settings — so it failed with
  "could not reach npm registry" behind a corporate proxy / VPN even when `npm`
  itself worked. It now shells out to `npm view`, which honors the user's
  proxy/registry config.

## [0.1.2] — 2026-06-23

### Fixed
- CLI version was a hardcoded constant that `npm version` didn't touch, so 0.1.1
  reported itself as `0.1.0` and the update check nagged endlessly. Version is now
  read from `package.json` at runtime and can never drift again.

## [0.1.1] — 2026-06-23

Zero-config `ccmap push`: a public badge service is now live and baked in.

### Added
- **Public hosted endpoint** `https://ccmap.fim.ai` baked into the CLI as the
  default — `ccmap push` works out of the box with no `--endpoint`.
- **Node badge server** (`src/server.ts`): a zero-dependency `node:http` port of
  the Cloudflare Worker with a JSON-file store and atomic, flush-on-shutdown
  persistence. Same routes and trust-on-first-use auth.

### Changed
- `DEFAULT_ENDPOINT` now points at `https://ccmap.fim.ai` (override with
  `CCMAP_ENDPOINT` or `ccmap login --endpoint`).
- Clearer message when no endpoint is configured.

## [0.1.0] — 2026-06-23

First public release.

### CLI
- `ccmap scan` — summarize local Claude Code + Codex usage (tokens, est. cost,
  streak, model mix) with a true-color terminal heatmap. Fully local, no upload.
- `ccmap render` — render a GitHub-style heatmap SVG, with themes
  (`claude`, `claude-light`, `github-dark/light`, `tokyo-night`, `dracula`,
  `nord`), animations (`ember` / `wave` / `cascade`), `--metric`, `--weeks`,
  and `--hide-border`.
- `ccmap report` — a full shareable HTML report: rank card with pixel-art tiers,
  headline stats, calendar heatmap, daily/cumulative/weekday-radar/model charts,
  a Claude-vs-Codex donut, interactive hover tooltips, and a live embed
  customizer with copy-paste snippets (incl. adaptive light/dark `<picture>`).
- `ccmap push` — publish per-day aggregates to a badge endpoint. First run picks
  a public username: prompts on a terminal (default = OS name), or takes
  `--user` / `CCMAP_USER`; non-interactive runs use the default silently.
- `ccmap start` — resident daemon, pushes on an interval and checks for updates.
- `ccmap login` — claim a specific username / point at your own server.
- `ccmap config`, `ccmap update`, `ccmap version`.

### Server
- Cloudflare Worker (`server/`): `POST /api/claim`, `POST /api/push`,
  `GET /u/:user.svg` (badge), `GET /u/:user` (HTML report). Per-user auth via
  `sha256(key)`; only aggregate counts and model names are stored.

### Privacy
- Only per-day token/cost counts and model names ever leave the machine — never
  prompts, code, or project names.

[0.6.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.6.0
[0.5.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.5.0
[0.4.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.4.0
[0.3.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.3.0
[0.2.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.2.0
[0.1.16]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.16
[0.1.15]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.15
[0.1.14]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.14
[0.1.13]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.13
[0.1.12]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.12
[0.1.11]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.11
[0.1.10]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.10
[0.1.9]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.9
[0.1.8]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.8
[0.1.7]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.7
[0.1.6]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.6
[0.1.5]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.5
[0.1.4]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.4
[0.1.3]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.3
[0.1.2]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.2
[0.1.1]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.1
[0.1.0]: https://github.com/tao-hpu/ccmap/releases/tag/v0.1.0
