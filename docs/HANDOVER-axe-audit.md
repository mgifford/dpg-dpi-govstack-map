# Handover: axe audit fix and /map/ accessibility (2026-12-07)

Status: **work in progress**. Delete this file before merging.

Lessons that should outlive this file are in `docs/ACCESSIBILITY.md` ("Map implementation notes" and "Automated").

**Update after merging `main` (PR #36, 2026-12-07):** `main` already groups organisations that share exact coordinates,
HTML-escapes popup text, starts at zoom 3, and audits at 1280px and 320px. So option 1 under "Unresolved" below and the
escaping item are done. This branch adds back what PR #36 lacked: the 2xx check, the routes it dropped from the audit
(`/map/`, `/organizations/`, `/graph/`, `/deployments/`, `/standards/`, `/accessibility/`), one accessible name per
marker, and the dark-scheme popup and attribution styles. After the merge, 60 of 64 audit checks pass. `/map/` still fails
`target-size` for 6 of 25 markers at 1280px and 1 at 320px, because nearby (not identical) markers overlap. Clustering,
or the SC 2.5.8 "Equivalent" exception, is what remains.

Branch: `claude/practical-cori-ocx2vn` (from `main` at `0554b0c`, after PR #34, the Community Health label).

## The original problem

`scripts/audit/axe.mjs` built each URL with `new URL(route, baseUrl)`. Every route starts with `/`, so the base path
`/dpg-dpi-govstack-map/` was dropped and `astro preview` answered 404. The audit has been checking the 404 page for every route
and always passed. Reproduced on this branch's base: all 9 routes got HTTP 404 and were reported "ok".

## Done and verified (on `astro preview`, Chromium, 1280 × 720)

1. **`scripts/audit/axe.mjs`**
   - Routes resolve under the base path: `new URL(route.replace(/^\//, ""), baseUrl)`. A base URL without a trailing `/`
     is normalised.
   - A page that doesn't answer 2xx fails the run (`response.ok()`). Checked: `AUDIT_BASE_URL=http://127.0.0.1:4321/` now
     fails with `HTTP 404 ... page not audited`.
   - Each route is checked in light and dark, one `browser.newContext({ colorScheme })` per scheme.
   - Added `/methodology/`, `/projects/chamilo/` (scored Community Health label) and `/projects/mosip/` (label reads
     "Not scored: the listed repository could not be read").
   - Result: all 12 routes pass in both schemes **except `/map/`** (target-size, see below).
2. **Leaflet attribution contrast in dark mode** (`src/styles/global.css`): dark-scheme styles for
   `.leaflet-control-attribution` and its links, under both `@media (prefers-color-scheme: dark)` and `[data-theme="dark"]`.
   The color-contrast violation on `/map/` (dark) is gone.
   - The rules are scoped to `#atlas-map` because `leaflet.css` loads **after** `global.css` in the build, so selectors
     of equal specificity lose to Leaflet's.
3. **Marker accessible name** (`src/components/AtlasMap.astro`): Leaflet 1.9.4 already gives the marker `div`
   `role="button"`, `tabindex="0"` and `title`. Its `alt` option only applies to `<img>` icons, so `alt: f.name` did
   nothing and has been removed. Before: `button "Drupal Association"` (name from contents) with the same text again as a
   description (from `title`) and a nested `img "Drupal Association"`. After: the dot is `aria-hidden="true"` and the
   accessibility tree has one `button "Drupal Association"` with an empty description (checked with CDP
   `Accessibility.getFullAXTree`).
4. **Marker hit area**: `iconSize: [24, 24]`, `iconAnchor: [12, 12]`, with the 14px dot (same size as before, since the
   site uses `box-sizing: border-box`) centred by `#atlas-map .atlas-marker { display: grid; place-items: center }`.
   Marker styles moved from inline styles to classes in `global.css`.
5. **Popup contrast**: the `#666` itself was fine (Leaflet's popup stays white, about 5.7:1). The real dark-mode failure
   was the popup heading: it takes the page's dark-mode text colour, `#e6edf3` on `#ffffff`, **1.18:1**. The page-load
   audit can't catch this because the popup is closed at load. Fixed by giving the popup, its tip, links and close button
   dark-scheme colours (same two forms as above) and replacing the inline `color: #666` with `.atlas-popup__meta`
   (`var(--color-text-muted)`). After the fix, axe scoped to an open popup (opened with a real mouse click, checked
   after the fade-in finishes) reports no violations in either scheme.
   - Caution for whoever edits this: swapping `#666` for `var(--color-text-muted)` **without** theming the popup background
     makes dark mode worse (`#8b949e` on white is about 2.9:1).

`npx prettier --check` passes on the changed `.mjs` and `.css` files.

## Unresolved

### 1. target-size still fails on `/map/` (light and dark): blocks a green audit

A larger hit area alone can't fix it. At the default zoom (2), many markers overlap, and several organisations share
**identical coordinates**, so all but the top marker in each stack can't be reached by pointer at **any** zoom level
(keyboard users can still Tab to them):

- Bangalore: IIIT Bangalore, MOSIP Foundation, Bahmni Coalition, eGov Foundation, EkStep Foundation
- Nairobi: OpenSPP Association, Ona, Ushahidi
- Kyiv: Diia.Engine Programme, Prozorro.Sale
- Camunda and Sovereign Cloud Stack Community; Viamo and KoboToolbox; OpenFn and United Nations (0 to 1px apart)

axe reports 12 markers at 1280 × 720. The audit prints only the first 3 nodes of each violation, so it looks smaller than
it is.

Options, in the order I'd suggest:

1. **Group features with identical coordinates into one marker** whose popup lists each organisation. No new dependency.
   Fixes the unreachable stacks, which is a real usability bug, not just an axe finding. Probably not enough on its own
   for the near-overlaps at zoom 2.
2. **Cluster nearby markers** (for example `leaflet.markercluster`). Fixes overlap at every zoom but adds a dependency and
   page weight. Check its keyboard and screen reader behaviour before adopting it.
3. **Rely on SC 2.5.8's "Equivalent" exception**: the List view tab on the same page offers the same information with
   large targets. If the owner accepts that, exclude map markers from `target-size` in `axe.mjs`, with a comment citing
   the exception. That is a policy decision for the maintainer, not something to slip in to get green.

### 2. The audits workflow has not been run on this branch

`.github/workflows/audits.yml` runs on pushes to `main`, `feat/**` and `fix/**`, and on pull requests to `main`. A
`claude/**` branch doesn't trigger it. Run it by hand:

```bash
gh api -X POST repos/mgifford/dpg-dpi-govstack-map/actions/workflows/audits.yml/dispatches -f ref=claude/practical-cori-ocx2vn
```

Expect the **Axe** job to be red until item 1 is resolved. That is correct: the audit is now honest. Don't merge the
audit fix alone into `main` without accepting that red, or resolving item 1 first.

### 3. Visual check not done

OpenStreetMap tiles are blocked by this sandbox's network proxy (HTTP 403), so screenshots here show no map. Still to
check by a person, ideally on a phone:

- Markers look the same as before (14px dot, white ring, shadow) and are easy to tap.
- The 24px focus outline around a focused marker looks right.
- The dark popup and dark attribution look right over the light OSM tiles.

### 4. Not checked, or found in passing (not changed)

- **No screen reader pass** (VoiceOver or NVDA) of the marker or popup. The name fix was checked in Chromium's
  accessibility tree only.
- **Space doesn't activate a marker.** Leaflet maps only Enter (`keypress`, keyCode 13) to `click`, but the element has
  `role="button"`, which leads people to expect Space too. A small `keydown` handler calling `marker.openPopup()` would fix
  it.
- **The popup HTML interpolates data without escaping** (`f.name`, `f.popup_label`, `f.popup_detail` in a template
  string passed to `bindPopup`). If ingested organisation data ever contains markup, it renders as HTML. Removing the
  marker's inline `aria-label` already took away one such spot.
- **Theme toggle (from reading the CSS, not tested):** `[data-theme="dark"]` sets dark variables, but nothing sets light
  variables for `[data-theme="light"]`. So under an OS dark preference, choosing "light" with the toggle probably still
  gives dark colours.
- The "ready-made diff" from the session that found the bug wasn't available here; the audit change was rewritten from
  the description.

## Running the audit locally

```bash
SKIP_GITHUB_ENRICHMENT=true npm run build
```

```bash
npx astro preview --host 127.0.0.1 --port 4321
```

Astro 7's `preview` runs as a background daemon and returns at once. Stop it with `npx astro preview stop`.

If Playwright's bundled browser isn't installed (as in Claude cloud sessions, which have Chromium at
`/opt/pw-browsers/chromium`), don't change the committed script. Run a temporary copy outside the repository, with a
`node_modules` symlink so its imports resolve:

```bash
T=$(mktemp -d) && ln -s "$PWD/node_modules" "$T/node_modules" && sed 's#chromium.launch({ args#chromium.launch({ executablePath: "/opt/pw-browsers/chromium", args#' scripts/audit/axe.mjs > "$T/axe.mjs" && node "$T/axe.mjs"
```

To audit an **open popup**: click a marker with `page.mouse.click` at its centre, wait until
`getComputedStyle(document.querySelector(".leaflet-popup")).opacity === "1"` (otherwise axe measures the fade-in and
reports false contrast failures), then run `new AxeBuilder({ page }).include(".leaflet-popup")`. Note that
`@axe-core/playwright` refuses a page from `browser.newPage()`; use `browser.newContext()` first.

---

Prepared with AI assistance (Claude Code). Reviewed by: nobody yet.
