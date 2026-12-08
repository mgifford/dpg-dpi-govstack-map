# Organization identity and duplicates — 2026-12-08

The Drupal Association duplicate is fixed. The audit also found a broader identity problem: raw
registry owner names are being emitted as new organizations instead of being matched to curated
records.

## What changed for Drupal

Before:

- `drupal-association` — curated, website, Portland coordinates, GitHub `drupal`, project `drupal`.
- `drupal-association-501c3-and-dries-buytaert-drupal-founder` — generated from the DPG owner string,
  Belgium, no website, same project.

After:

- one `drupal-association` record;
- the raw owner string is preserved in `aliases`;
- the generated record's provenance and project association are merged into the canonical record;
- DPG ingestion now maps the GitHub owner `drupal` to `drupal-association`, so the duplicate will not
  be recreated;
- the curated record keeps its verified website, country, city, coordinates, GitHub and LinkedIn.

## Other candidates

`npm run audit:organizations` writes `data/processed/organization-duplicates.json`. Before the
curated cleanup it found 19 candidate pairs among 258 organizations. After applying 14 merges, it
finds **5 candidates among 244 organizations**, all reviewed as false positives.

### Applied merges

The following 14 duplicate records were folded into 13 canonical organizations, with project,
relationship, funder and people references updated:

`openspp`, `opencrvs-limited`, `the-mifos-initiative`, `ushahidi-inc`, two FAO variants,
`the-norwegian-digitalisation-agency`, `government-technology-agency-singapore`,
`the-linux-foundation`, `nordic-institute-for-interoperability-solutions-niis`,
`management-sciences-for-health-msh`, `tattle-civic-technologies-pvt-ltd`, `bluesquare-sa` and
`egovernments-foundation`.

The merge map is in `scripts/lib/organization-merges.ts`; the applied cleanup is
`npm run organizations:merge`. The monthly update now seeds organizations from the previous
snapshot, so these aliases survive future refreshes.

### Previously recommended merges (now applied)

| Canonical                                   | Variant                                                               | Evidence                                                       |
| ------------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------- |
| `openspp-association`                       | `openspp`                                                             | same normalized name; shared project                           |
| `opencrvs`                                  | `opencrvs-limited`                                                    | same normalized name; shared project                           |
| `mifos-initiative`                          | `the-mifos-initiative`                                                | same normalized name; same GitHub org                          |
| `ushahidi-org`                              | `ushahidi-inc`                                                        | same normalized name; same GitHub org                          |
| `fao`                                       | `food-and-agriculture-organization-of-the-united-nations` and `…-fao` | same normalized name / high name similarity                    |
| `norwegian-digitalisation-agency`           | `the-norwegian-digitalisation-agency`                                 | same normalized name; both Norway                              |
| `government-technology-agency-of-singapore` | `government-technology-agency-singapore`                              | same normalized name; both Singapore                           |
| `linux-foundation`                          | `the-linux-foundation`                                                | same normalized name; country mismatch needs correction        |
| `niis`                                      | `nordic-institute-for-interoperability-solutions-niis`                | same GitHub org; overlapping name; shared X-Road               |
| `management-sciences-for-health`            | `management-sciences-for-health-msh`                                  | same GitHub org; overlapping name                              |
| `tattle-civic-tech`                         | `tattle-civic-technologies-pvt-ltd`                                   | same GitHub org; overlapping name                              |
| `bluesquare`                                | `bluesquare-sa`                                                       | same normalized name                                           |
| `egov-foundation`                           | `egovernments-foundation`                                             | one name contains the other; shared project; medium confidence |

### Remaining audit candidates (keep separate)

| Pair                                                                 | Why it is not automatically a duplicate                           |
| -------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Google / Google Health                                               | distinct product/organizational unit sharing a GitHub org         |
| University of Oslo / HISP Centre, University of Oslo                 | distinct institution and research centre; shared DHIS2 GitHub org |
| Open Government Products / Government Technology Agency of Singapore | OGP is a distinct unit within GovTech, not the same legal entity  |
| Bahmni Coalition / Bahmni                                            | coalition and product/community are different things              |
| KoboToolbox / Kobo, Inc                                              | project/community and company are different things                |

The lesson is that **same GitHub organization is not identity**. It is a useful supporting signal but
produces false positives for universities, foundations, parent companies and product units.

## Identifier strategy

Use identifiers in this order:

1. **Verified external identifier** — Wikidata QID for governments/IGOs, ROR for research
   organizations, LEI or OpenCorporates company number for legal entities, ISNI where appropriate.
   These are now represented by `external_ids` on the organization schema.
2. **Canonical official URL/domain** — normalize scheme/host, strip `www.`, trailing slash and
   tracking parameters. Use the organization's own page, not a project page. A shared domain can
   still represent multiple units, so it is not sufficient alone.
3. **Normalized legal name + country** — remove punctuation and legal suffixes (`Inc`, `Ltd`,
   `SA`, `Association`, `Foundation`, `501c3`, etc.), then compare with aliases. Country is a
   tie-breaker, not part of the name key.
4. **Aliases** — preserve raw registry owner strings, former names and local-language names. The
   Drupal raw owner string is now an alias.
5. **Supporting signals only** — GitHub organization, LinkedIn URL, city, coordinates and project
   association. They help review; they must not create or merge an organization on their own.

Internal `id` remains the stable public identifier. If an ID is retired, keep an alias/redirect
mapping rather than silently reusing the slug. `external_ids` and `aliases` are additive schema
fields; existing records parse with empty values.

## Why DPG owner strings duplicate records

The DPG Registry supplies a free-text `ownerName` and sometimes a source repository. The ingestion
code generated a slug from that raw string, so:

- a legal description became part of the name;
- the registry's origin country (often the founder's location) replaced the curated HQ;
- no website or coordinates were attached;
- the same project was counted under two organizations.

The fix is not just a name cleanup. Ingestion needs a deterministic alias table keyed by the most
stable available signal (repository owner where possible), then a review queue for unmatched owner
strings. Do not auto-merge by fuzzy name alone.

## Next steps

- Add aliases for the canonical organizations that are not in the manual seed so future DPG owner
  variants resolve directly; the previous-snapshot seed is the current safety net.
- Add Wikidata/ROR/LEI/OpenCorporates IDs for the highest-impact organizations first.
- Make the DPG owner alias table cover known registry strings; log unmatched owner names for review.
- Keep the duplicate audit in the build so new duplicates are visible immediately.
- Add a redirect/alias mechanism if a public organization ID changes.
