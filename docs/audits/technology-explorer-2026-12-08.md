# Technology explorer — Phase 5a (2026-12-08)

Status: **index, detail pages, filters, JSON/CSV, navigation and search integration implemented with
live Bebbo/Chamilo profiles**. The committed snapshot has 3 profiled repositories and 10 controlled
technologies.

## Index

`/technologies/` lists every technology entry with:

- stable technology id and display name;
- category and roles;
- project and repository counts;
- declared versions, evidence count and last observation;
- links to detail pages.

Filters: free-text search over technology, project, category and versions; category select; role
select. The count is announced with `aria-live="polite"`; hidden rows are not deleted and clearing
the controls restores them. The table has a caption, column headers and row headers.

## Detail pages

`/technologies/{id}/` shows:

- category, roles, project/repository/evidence counts;
- a table of projects, repositories, repository roles, technology roles, declared versions,
  evidence counts, source files and last observation;
- declared-version limitations;
- evidence and limitations, with links to methodology and data collection health.

Only technologies linked to an Atlas project get a page. Unlinked repository profiles are excluded
rather than published with no project context.

## APIs

`npm run generate:technical` writes:

- `public/api/technologies.json` with `schema_version`, `generated_at`, technologies, uses and stats;
- `public/api/technologies.csv` with one row per technology.

The JSON uses snake_case for consistency with the other public APIs. An empty array is valid and
means no profiles were collected. The build runs the generator before Astro, so the explorer and
exports cannot disagree with the processed profiles.

## Search and navigation

- “Technologies” is in the primary navigation.
- Project search documents include detected technology names when profiles exist; a search for
  “Drupal” or “React Native” can return the project. The technology explorer remains the place for
  cross-project technology discovery.
- `/technologies/` is in the default axe route list; the browser audit checks the index or the
  explicit empty state, filters, and axe.

## Fixture verification

A temporary Bebbo/Chamilo fixture was built, inspected and removed before commit:

- 8 technology entries (including React Native, React, Drupal, Symfony, Doctrine, Jest, PHPUnit and
  TypeScript);
- searching “React” reduced the table from 8 to 2 rows and updated the live count;
- `/technologies/react-native/` linked to Bebbo and listed one use;
- the project technical section rendered on Bebbo;
- axe reported 0 violations on the index, the detail page and the project page.

No fixture data is committed.

## Current live state

The committed explorer shows 10 technologies from 3 repositories across 2 projects: Doctrine,
Drupal, GitHub Actions, Jest, PHPUnit, React, React Native, Symfony, TypeScript and Vue. Searching
“React” reduces the table to React and React Native. `/technologies/react-native/` links to Bebbo.
The remaining 183 repositories are unprofiled; the empty state still covers any future snapshot
with no profiles.

## Next

- Extend technical profiles to the remaining repositories with a bounded token-backed run.
- Phase 6: typed technical relationships and rarity-weighted similarity.
- Phase 7–8: accessibility and acceptance evidence for the technical views.
