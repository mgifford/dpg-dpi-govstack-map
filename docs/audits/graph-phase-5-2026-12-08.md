# Graph Phase 5 — deterministic thematic similarity baseline (2026-12-08)

Status: **diagnostic baseline only**. This is the first Phase 5 artefact. It produces a capped,
reviewable candidate list and keeps the uncapped pairs for diagnostics. It does **not** publish a
similarity label on the page or the public API, and it does not add embeddings.

See [the session lessons](session-lessons-2026-12-07.md) for the Phase 0–4 context and the
[relationship evidence review](relationship-evidence-review-2026-12-08.md) for the predicate cleanup
that precedes this phase.

## Method

Terms are explicit catalogue values only:

- taxonomy themes from `dpi_domains`, `categories`, `subcategories`, `tags` and
  `govstack_building_blocks` (sector, cross-cutting practice and building-block themes);
- exact `standards_alignment` and `interoperability_frameworks` aliases from the metadata layer;
- raw `dpi_domains`, `categories`, `subcategories` and `tags` values.

Generic registry and transport values are excluded explicitly (`open software`, `open data` as a raw
category, `web`, `backend`, `api`, `https`, `json`, `html`, `css`, `csv`, `openapi`, `rest`,
`database`, `mobile`, `desktop`, `library`, `data portal`, `cloud service`, and similar). Raw values
that appear in more than 40% of projects are also excluded. Taxonomy themes, standards and domains
are never excluded by frequency because they are already controlled vocabulary.

Each pair is scored with:

- **Jaccard** = shared terms / union of terms;
- **coverage** = shared terms / the smaller term set;
- **specific shared terms** = shared terms that are a taxonomy theme, standard or domain.

A pair is a candidate only when it shares at least two terms, has Jaccard ≥ 0.10, coverage ≥ 0.20,
and at least one specific shared term.

Labels are review aids, not recommendations:

| Label    | Rule                                                                                                                        |
| -------- | --------------------------------------------------------------------------------------------------------------------------- |
| Strong   | at least 3 shared terms, smaller set of at least 3 terms, Jaccard ≥ 0.30, coverage ≥ 0.40, at least 2 specific shared terms |
| Moderate | at least 2 shared terms, Jaccard ≥ 0.15, at least 1 specific shared term                                                    |
| Weak     | passes the candidate filter but not the moderate rule                                                                       |

Candidates are capped at **5 per project** in the review list. The uncapped set is retained in the
diagnostics file. A recorded relationship is marked, not hidden.

## Result

| Item                                                      |             Count |
| --------------------------------------------------------- | ----------------: |
| Projects                                                  |               288 |
| Projects with at least one term                           |               280 |
| Projects with a specific term                             |               187 |
| Projects with no terms                                    |                 8 |
| Terms                                                     |               354 |
| Specific terms                                            |                53 |
| Generic terms excluded                                    |                27 |
| Pairs evaluated                                           |            39,060 |
| Candidate pairs                                           |             2,636 |
| Strong / moderate / weak                                  | 202 / 2,100 / 334 |
| Capped candidates across projects                         |               869 |
| Candidate pairs that already have a recorded relationship |                25 |

The high number of moderate candidates is expected: many projects share broad sector themes such as
health or data collection. The labels are deliberately a review queue, not a published claim. The
`strong` list includes pairs that share two broad themes and one tag; that is a metadata overlap, not
a collaboration recommendation.

## Sample for review

### Strong

| Source                   | Target           | Jaccard | Coverage | Shared terms                                                                                   | Recorded |
| ------------------------ | ---------------- | ------: | -------: | ---------------------------------------------------------------------------------------------- | -------- |
| Connect For Life         | if me            |    1.00 |     1.00 | tag:communications, tag:healthcare, theme:citizen communication, theme:health                  | no       |
| Data to Policy Navigator | Doptor Open Data |    1.00 |     1.00 | tag:data collection, theme:data collection, theme:open data                                    | no       |
| Data to Policy Navigator | PRISM            |    1.00 |     1.00 | tag:data collection, theme:data collection, theme:open data                                    | no       |
| Doptor Open Data         | PRISM            |    1.00 |     1.00 | tag:data collection, theme:data collection, theme:open data                                    | no       |
| FireForm                 | FormSG           |    1.00 |     1.00 | tag:data collection, tag:workflow management, theme:data collection, theme:workflow automation | no       |

### Moderate

| Source                          | Target            | Jaccard | Coverage | Shared terms                                 | Recorded |
| ------------------------------- | ----------------- | ------: | -------: | -------------------------------------------- | -------- |
| Avni                            | Open-Pryv.io      |    1.00 |     1.00 | tag:data collection, theme:data collection   | no       |
| Bisa Health                     | OpenTeleRehab     |    1.00 |     1.00 | tag:healthcare, tag:telehealth, theme:health | no       |
| Care \| Open Healthcare Network | Ersilia Model Hub |    1.00 |     1.00 | tag:healthcare, theme:health                 | no       |
| Care \| Open Healthcare Network | Everwell Hub      |    1.00 |     1.00 | tag:healthcare, theme:health                 | no       |
| Care \| Open Healthcare Network | HCW@Home          |    1.00 |     1.00 | tag:healthcare, theme:health                 | no       |

### Weak

| Source                          | Target                            | Jaccard | Coverage | Shared terms                 | Recorded |
| ------------------------------- | --------------------------------- | ------: | -------: | ---------------------------- | -------- |
| Care \| Open Healthcare Network | kotlin-fhir                       |    0.14 |     1.00 | tag:healthcare, theme:health | no       |
| Care \| Open Healthcare Network | Reference Web Portal (OHS Player) |    0.14 |     1.00 | tag:healthcare, theme:health | no       |
| Ersilia Model Hub               | kotlin-fhir                       |    0.14 |     1.00 | tag:healthcare, theme:health | no       |
| Ersilia Model Hub               | Reference Web Portal (OHS Player) |    0.14 |     1.00 | tag:healthcare, theme:health | no       |
| Everwell Hub                    | kotlin-fhir                       |    0.14 |     1.00 | tag:healthcare, theme:health | no       |

## Review protocol before publishing a label

1. Review a sample of at least 20 pairs across strong, moderate and weak. For each pair, check that
   the shared terms describe the same function rather than the same broad sector.
2. Record false positives and add any new generic terms to the exclusion list with a reason.
3. Recompute and confirm that excluded terms are not carrying the match.
4. Publish only a capped, reviewed list with coverage and shared terms; never publish a bare score.
5. Keep the recorded-relationship flag visible so a similarity candidate is not mistaken for a
   recorded partnership.
6. Do not add embeddings until the structured baseline has been reviewed and shown to be
   insufficient.

## Reproduce

```bash
npm run audit:similarity
npm run validate:data
npm run build
```

Machine-readable output: `data/processed/similarity-diagnostics.json` (1.3 MB, internal diagnostics;
not copied to `public/api`). The report is deterministic for a given Atlas snapshot.
