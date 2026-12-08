# Repository technical profiles — Phase 3a (2026-12-08)

Status: **detection core and collector implemented; live profiles collected**. Three repositories
(Bebbo mobile, Bebbo CMS and Chamilo LMS) have committed profiles.

## Data model

`src/lib/technology.ts` defines:

- `TechnologyEvidence` — technology id, category, role, declared version, confidence, repository,
  source path, source URL, observation date and detection rule.
- `RepositoryTechnicalProfile` — repository id, revision, raw language bytes, technology evidence and
  observation date.
- `technologyRules` — the controlled package-to-technology map, currently covering Composer,
  npm, PyPI, Maven, Gradle, Go, Cargo, RubyGems and pub.
- `languagePercentages()` — percentages calculated from raw GitHub `/languages` byte counts.
- `buildRepositoryProfile()` — deterministic sort and deduplication.

Stored at `data/processed/technical-profiles.json` by
`npm run technical:collect -- --project <id> | --repo <url> | --missing [--limit N] [--dry-run]`.

## Detection rules

The detector reads text only and never installs or executes project code. It handles:

- `package.json`, `composer.json`, `pyproject.toml`, `requirements.txt`, `Pipfile`, `pom.xml`,
  `build.gradle`/`.kts`, `go.mod`, `Cargo.toml`, `Gemfile`, `pubspec.yaml`;
- root `Dockerfile`, Compose, Kubernetes/Helm descriptors, GitHub Actions workflows, OpenAPI and
  Swagger files, common testing configuration and localization directories.

Roles are explicit: `runtime`, `development`, `testing`, `deployment`, `external_service` or
`unknown`. Development and test dependencies are never reported as runtime. Unknown packages are
ignored rather than guessed; the rule map is the controlled vocabulary and expands with tests.

## Bebbo and Chamilo fixtures

The tests use the real Bebbo repository URLs and representative manifests:

| Project      | Fixture                                                                                       | Detected evidence                                                    |
| ------------ | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Bebbo mobile | `package.json` with `react-native`, `react`, `jest`, `typescript`                             | React Native and React runtime; Jest testing; TypeScript development |
| Bebbo CMS    | `composer.json` with `drupal/core-recommended`, `symfony/framework-bundle`, `phpunit/phpunit` | Drupal and Symfony runtime; PHPUnit testing                          |
| Chamilo      | `composer.json` with `symfony/framework-bundle`, `doctrine/orm`                               | Symfony and Doctrine runtime                                         |

These are fixture tests, not a claim that the live snapshots have been collected.

## Languages

The collector calls `GET /repos/{owner}/{repo}/languages`, stores the raw bytes and lets Phase 4
calculate percentages and textual/visual distribution. No percentages are stored, so the raw data
can be re-used.

## Bounded collection

- At most 25 files per repository, 256 KB per file.
- Root manifests are selected from a fixed allow-list.
- At most five CI workflow files and three files per Kubernetes/Helm directory.
- Files over the size limit or without base64 content are skipped.
- The collector is limited by `--limit` (default 10) to respect GitHub rate limits.
- It uses the existing cache and concurrency-limited transport.

## Limitations

- Only the default branch is read; a dependency declaration is not evidence of a deployed version.
- Transitive dependencies are not resolved.
- SDK availability is not proof of service use.
- The profile is not a health, security or accessibility assessment.
- GitLab repositories are unsupported in this increment.
- Profiles exist for 3 of 186 repositories; the rest of the Atlas is still unprofiled.

## Verification

- `tests/technology.test.ts` covers Bebbo, Chamilo, development-vs-runtime roles, Python, Maven,
  Gradle, Go, Cargo, Gem, pub, deployment/testing/API/localization files, unknown packages,
  language percentages, deterministic deduplication and stable identifiers.
- `npm run check` and the full test suite pass.
- The collector does not modify the Atlas dataset or public API; its output is a separate processed
  artefact.

## Live profiles

| Repository   | Languages                                                                                  | Controlled technologies                                     |
| ------------ | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Bebbo mobile | TypeScript, JavaScript, Kotlin, Swift, Ruby, Java, Objective-C, Shell                      | React Native, React, Jest, TypeScript, GitHub Actions       |
| Bebbo CMS    | PHP, CSS, JavaScript, HTML, Twig, Perl, Dockerfile, Shell                                  | Drupal, PHPUnit, GitHub Actions                             |
| Chamilo LMS  | PHP, JavaScript, Vue, HTML, Twig, Gherkin, Go Template, TypeScript, CSS, SCSS, Java, Shell | Symfony, Doctrine, Vue, TypeScript, PHPUnit, GitHub Actions |

The Bebbo CMS statistics endpoints were unavailable during the run; the profile still records its
manifests and languages, and the missing metric states remain visible.

## Next

- Extend profiles to the rest of the Atlas with a bounded token-backed run.
- Phase 4 aggregates these profiles into project-level views.
