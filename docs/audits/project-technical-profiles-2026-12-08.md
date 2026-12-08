# Project technical profiles — Phase 4a (2026-12-08)

Status: **aggregation, project section and methodology implemented**. Live profiles are not
committed because GitHub API collection is rate-limited in this environment.

## Aggregation

`src/lib/technical-profile.ts`:

- matches repository profiles to a project through canonical GitHub identity, so trailing slashes and
  case differences do not matter;
- sums raw language bytes across profiled repositories and calculates shares from the total;
- deduplicates technology evidence by canonical id and retains every role, repository role,
  declared version, confidence and evidence count;
- reports `profiledRepositoryCount` against the project's listed GitHub repositories, and sets
  `complete: false` when coverage is partial;
- returns `null` when no repository has a profile, so an empty section is not shown.

## Project page

`ProjectTechnicalProfile.astro` adds a **Technical profile** section when a profile exists:

- a language table with share, raw bytes and repository count (the non-visual alternative to a
  chart);
- runtime technology cards with category, roles, repository coverage, evidence count, confidence
  and declared versions;
- development/testing/deployment technologies in a disclosure;
- a “How this profile was collected” disclosure with limitations;
- a partial-coverage statement when not every repository has a profile.

Language shares are explicitly described as byte-weighted. A declaration is not a deployed version,
and the profile is not a quality, security, accessibility or fitness-for-assessment.

## Fixture verification

A temporary fixture was built from representative Bebbo and Chamilo manifests, rendered through the
real project page and removed before commit. It verified:

| Project | Languages                            | Runtime technologies                           | Axe          |
| ------- | ------------------------------------ | ---------------------------------------------- | ------------ |
| Chamilo | PHP, JavaScript, CSS (3 rows)        | Symfony, Doctrine (2 cards)                    | 0 violations |
| Bebbo   | JavaScript, TypeScript, PHP (3 rows) | React Native, React, Drupal, Symfony (4 cards) | 0 violations |

Bebbo's fixture combines the mobile and CMS repositories; Chamilo's fixture is its single LMS
repository. The fixture file was not committed and is not public data.

## Live status

`npm run technical:collect` cannot populate Bebbo or Chamilo here because GitHub returns 403 rate
limit exceeded without a token. The section is therefore absent from the committed static build.
This is a collection-environment limitation, not an aggregation failure.

## Next

- Run the collector with `GITHUB_TOKEN` for Bebbo and Chamilo, commit the real profiles, and repeat
  the before/after evidence with live data.
- Phase 5: `/technologies/` index, detail pages, filters, JSON/CSV and search-index entries.
- Phase 6: typed technical relationships and rarity-weighted similarity.
