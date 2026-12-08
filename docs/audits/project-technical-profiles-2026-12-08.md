# Project technical profiles — Phase 4a (2026-12-08)

Status: **aggregation, project section and methodology implemented with live profiles**. Bebbo
(mobile + CMS) and Chamilo now have committed technical profiles.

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

## Live verification

Live profiles were collected on 2026-12-08 and render through the real project pages:

| Project | Profiled repositories | Languages                                                                                                     | Runtime technologies        | Axe                                 |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------- | ----------------------------------- |
| Bebbo   | 2/2                   | TypeScript, JavaScript, Kotlin, Swift, Ruby, Java, Objective-C, Shell, PHP, CSS, HTML, Twig, Dockerfile, Perl | React Native, React, Drupal | 0 violations (320/1280, light/dark) |
| Chamilo | 1/1                   | PHP, JavaScript, Vue, HTML, Twig, Gherkin, Go Template, TypeScript, CSS, SCSS, Java, Shell                    | Symfony, Doctrine           | 0 violations (320/1280, light/dark) |

Bebbo's section combines the mobile and CMS repositories; Chamilo's is its single LMS repository.
Testing and development technologies (Jest, PHPUnit, TypeScript, Vue, GitHub Actions) remain in the
non-runtime disclosure.

## Live status

Three of 186 repository records have profiles. The rest of the Atlas is unprofiled; the project
section is absent for those projects rather than claiming they use no technology.

## Next

- Run the collector with `GITHUB_TOKEN` for Bebbo and Chamilo, commit the real profiles, and repeat
  the before/after evidence with live data.
- Phase 5: `/technologies/` index, detail pages, filters, JSON/CSV and search-index entries.
- Phase 6: typed technical relationships and rarity-weighted similarity.
