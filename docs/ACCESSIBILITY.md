# Accessibility Statement

## Commitment

The Digital Public Infrastructure Ecosystem Atlas is designed as an accessibility-first public-interest platform.

Target conformance:

- WCAG 2.2 AA minimum
- AAA where feasible for content and interaction design

Accessibility is treated as a platform requirement, not a polish task.

---

## Design Principles

The Atlas prioritizes:

- keyboard-first interaction
- semantic HTML before ARIA
- table and list alternatives for every visualization
- progressive enhancement over JavaScript dependence
- reduced-motion support
- support for high contrast and dark mode
- readable layouts at 400% zoom
- avoiding hover-only and map-only workflows

---

## Current Accessibility Patterns

Implemented patterns in the current codebase include:

- skip link in the base layout
- semantic landmark structure in the site shell
- visible focus styles
- reduced-motion support in global styles
- dark mode and forced-colors support in global styles
- map page backed by tabular deployment data
- compare page backed by plain HTML tables
- organization, project, and deployment pages rendered as server-generated content

Relevant implementation files:

- [src/layouts/Base.astro](../src/layouts/Base.astro)
- [src/styles/global.css](../src/styles/global.css)
- [src/pages/map.astro](../src/pages/map.astro)
- [src/pages/compare.astro](../src/pages/compare.astro)

---

## Map Accessibility

The map is not the primary interface.

Every map workflow should also be available through:

- structured tables
- linked lists
- search-first navigation
- keyboard-accessible page routes
- downloadable data

Current approach:

- map view for exploration
- deployment and organization tables as non-visual alternatives
- semantic link-based drill-down to projects and organizations

Future hardening work:

- explicit keyboard panning and zoom shortcuts
- more robust marker navigation patterns
- richer accessible summaries for filtered map states

### Map implementation notes (`src/components/AtlasMap.astro`)

- **Marker name:** Leaflet 1.9 gives a keyboard marker `role="button"`, `tabindex="0"` and the `title` option. Its `alt`
  option applies only to `<img>` icons, so it does nothing on a `divIcon`. The marker's one accessible name is its
  `title`, and the visible dot is `aria-hidden`. Adding a name inside the marker as well (for example `role="img"` with
  `aria-label`) makes screen readers hear it twice. Check names in the browser's accessibility tree, not by reading markup.
- **Target size:** the hit area is 24 × 24 CSS pixels (WCAG 2.2 SC 2.5.8), with a 14px dot centred in it.
- **Grouping:** organisations that share exact coordinates are one marker, named "N organisations at this location",
  whose popup lists each of them. Popup text is HTML-escaped.
- **Known issue: nearby markers still overlap.** Grouping matches exact coordinates only, so markers a few kilometres
  apart still overlap at the default zoom: axe reports `target-size` on `/map/` for 6 of 25 markers at 1280px and 1
  at 320px (December 2026). Keyboard users can still reach every marker, and the List view lists them all. Clustering
  nearby markers is the remaining fix.
- **Dark scheme:** Leaflet's attribution and popup colours assume a light background. The overrides in
  `src/styles/global.css` are scoped to `#atlas-map` because `leaflet.css` loads after `global.css` in the build, so
  selectors of equal specificity lose to Leaflet's. A popup colour that uses a theme variable is only safe when the
  popup's background follows the theme too (`#8b949e` on Leaflet's white is about 2.9:1).

### Graph implementation notes (`src/pages/graph.astro`, `src/components/ProjectGraph.astro`)

- **Recorded relationships only.** The canvas is an enhancement over a server-rendered relationship
  table. Similarity, complementarity and collaboration proposals are not drawn yet.
- **Isolates are not drawn.** Entities with no recorded relationship are listed under a searchable
  “Needs research” section. They are not deleted and are not evidence of inactivity.
- **Keyboard exit.** The canvas no longer intercepts Tab. ArrowLeft/ArrowRight move between nodes and
  Escape resets the view; Tab and Shift+Tab leave the canvas. The skip link opens the list view and
  moves focus to its heading.
- **Direction.** Reviewed directional edges use an arrow. Unreviewed directional edges are dashed,
  have no arrow, and say “direction not reviewed” in the list. Symmetric `aligned_with` edges have no
  arrow.
- **Evidence in the list.** The list shows the predicate description, direction status, evidence and
  curator confidence; `strength` remains in the API. Both are curator-supplied labels, not
  probabilities.
- **Theme and print.** The graph colours follow the light/dark theme, including an explicit light
  choice on a dark OS. Printing the graph page prints the server-rendered relationship list instead
  of the canvas.
- **Tables and reflow.** Community Health and technical tables are wrapped in labelled, focusable
  scroll regions so the page reflows at 320px without two-dimensional page scrolling. The axe audit
  checks this at 320px.
- **Header and sidebars that stay on screen.** The site header sticks to the top only on viewports
  at least 80rem wide and 40rem tall, where it fits on one row. Below that it scrolls away with the
  page, and the navigation wraps on its own row. Until December 2026 it was always sticky: at 320px
  the wrapped navigation made it 387px tall, covering 60% of a 640px screen and the focused element
  (WCAG 1.4.10, 2.4.11). On wide screens `scroll-padding-top` keeps in-page links and focus clear of
  it. The catalogue's filter sidebar and the Details sidebars of project and organization pages
  stick only beside the main column, on viewports at least 901px wide and 40rem tall. Each is no
  taller than the viewport and scrolls inside itself, so its foot is never out of reach. The Details
  sidebars are focusable (`tabindex="0"`), so keyboard users can scroll a long one, such as Nextcloud
  Server's 195 declared countries.
- **Metadata links are separate.** The page has a collapsed “Metadata links” section for links
  derived from catalogue fields. They are not drawn in the recorded canvas, and the section explains
  that they are not integration, partnership or conformance claims.
- **Capability matrix.** `/capabilities/` uses an HTML table with row headers, a caption and textual
  “Mapped” / “Not mapped” states. It is horizontally scrollable at narrow widths and does not use
  colour alone. “Mapped” is not a compliance claim; “Not mapped” is not absence of capability.
- **Axe cannot validate the canvas semantics.** `npm run audit:graph-browser` checks connected-node
  count, edge/list parity, isolate search, Tab exit, list focus, skip link, the theme toggle, the
  printed-list fallback and axe (including `wcag21a` and best-practice rules). Manual screen reader
  review is still required.

---

## Technical views (`/technologies/`, `/technologies/{id}/`, `/technologies/similarity/`)

- **Tables are the primary interface.** Technology lists, project uses, roles, versions, evidence and similarity pairs are server-rendered HTML tables with captions, column headers and row headers. There is no chart-only view.
- **Filters are keyboard-operable.** Search, category and role controls use native inputs/selects with visible labels. Filtering hides rows without deleting them; clearing restores the full list. The result count is a polite status message.
- **Empty states are explicit.** When no profile exists, or no similarity pair clears the threshold, the page states that this is a collection gap and links to data collection health and methodology. It does not imply that projects use no technology or are unrelated.
- **No colour-only meaning.** Roles, scores, confidence and coverage are text. Score decimals are not encoded by a bar or colour.
- **Method and limitations are available.** The explorer, detail pages and similarity page link to the technical-profile methodology; method/limitations are also in the page content or a disclosure.
- **Heading structure.** The index has _Filter technologies_ and _Technology index_ sections; detail pages separate _Where it appears_, _Declared versions_ and _Evidence and limitations_; the similarity page has a _Project pairs_ section.
- **Automated coverage.** `/technologies/` and `/technologies/similarity/` are in the default axe route list (light/dark, 1280/320 px). Browser checks cover the empty state and, when data exists, filtering. The axe audit now also checks WCAG 1.4.10 reflow at 320px: the page must not require horizontal page scrolling, though tables may scroll inside a labelled region. Axe cannot validate the meaning of a technology declaration or the quality of a similarity score; manual review is still required.

---

## Testing Strategy

Accessibility testing should combine automated and manual checks.

### Automated

Planned/required automated coverage:

- axe-core checks against key routes
- pa11y checks against built pages
- Lighthouse accessibility audits
- build-time validation to ensure accessible fallbacks remain published

`npm run audit:axe` (`scripts/audit/axe.mjs`, run by the audits workflow) checks each route in light and dark
(`prefers-color-scheme`). It fails a page that doesn't answer with a 2xx status, so it can't pass by auditing a 404 page.
Until December 2026 it did exactly that: routes written as `/projects/` replaced the `/dpg-dpi-govstack-map/` base path.
At 320px it also fails a page that scrolls sideways. At every width it fails a sticky or fixed element at
least half the viewport wide that stays on screen while the page scrolls and covers more than a quarter
of the viewport's height. When adding a route, keep the leading `/`; the script resolves it under the base path. The default route
list excludes `/map/` until nearby markers are clustered: its known `target-size` overlap is a manual
check and can be reproduced with `AUDIT_ROUTES=/map/`.
The four combinations of colour scheme and width run at the same time. Set `AUDIT_CONCURRENCY=1` to run them one
after another, for example when investigating a failure.

What it doesn't see:

- **States behind interaction**, such as an open map popup. In December 2026 the worst dark-mode contrast failure
  (popup heading, 1.18:1) was only visible with a popup open. Open it with a real click, wait for Leaflet's fade-in to
  finish (otherwise axe measures half-transparent colours), then run axe on `.leaflet-popup`.
- **Every node.** The script prints the first 3 nodes of each violation; the real count can be much higher.

`tests/project-card.test.ts` fails when an `aria-label` or `aria-labelledby` is put on a plain element such as a
`div` or `p` with no role. Browsers and screen readers may ignore such a name, and axe reports it as "needs review",
which `audit:axe` does not print. Use visible text instead, or a role that takes a name.

### Manual

Manual review should include:

- keyboard-only navigation across all primary routes
- screen reader review with NVDA, VoiceOver, or Orca where available
- zoom testing to 200% and 400%
- reduced-motion verification
- high contrast and forced-colors review
- mobile touch testing

---

## Recommended Manual Test Routes

Run manual checks on at least:

- `/`
- `/projects/`
- `/projects/[id]`
- `/organizations/`
- `/compare/`
- `/map/`
- `/graph/`
- `/deployments/`
- `/technologies/`
- `/technologies/similarity/`
- `/projects/[id]` with a technical profile, when data exists
- `/standards/`
- `/accessibility/`

---

## Keyboard Testing Guidance

Verify that users can:

- reach the skip link immediately on page load
- navigate primary navigation and footer links
- activate filters and links without pointer input
- read comparison tables cell by cell
- reach map alternatives without entering the map widget
- complete core discovery tasks from search/list/table views alone

---

## Screen Reader Testing Guidance

Verify that:

- page titles are descriptive
- heading hierarchy is coherent
- tables have meaningful headers
- meters and score bars expose readable values
- links make sense out of context
- dynamic UI does not hide essential content from assistive technology

---

## Reporting Accessibility Issues

When filing an issue, include:

- affected page or route
- browser and operating system
- assistive technology, if relevant
- exact steps to reproduce
- expected behavior
- observed behavior
- WCAG success criterion if known

Accessibility issues should be treated as product defects, not enhancements.
