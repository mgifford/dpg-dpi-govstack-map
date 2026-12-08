# Relationship evidence review — 2026-12-08

Status: **applied**. This review covers the 23 recorded relationships that used `integrates_with` or
`participates_in` but whose evidence prose described thematic overlap or an architecture pattern
rather than a documented integration, membership or implementation record.

## Decision rule

The predicate registry is the contract:

- `integrates_with` — “A documented integration or interoperability path. The evidence should name
  the interface, data flow or deployment.”
- `participates_in` — “The source participates in the target standard, community or framework.”
  The guidance asks for a membership, implementation or participation record.

A predicate is only used when its own evidence guidance is met. The review read all 23 records and
found that none named an interface, data flow, deployment, membership or implementation record. The
prose was consistently “common patterns”, “often connected”, “compatible layers” or “positioned
within OpenHIE”. Those are alignment claims, not integration or participation claims.

**Decision:** reclassify all 23 records to `aligned_with` (symmetric) and add explicit
`source_kind` / `target_kind`. This keeps the connection visible without asserting an integration
that the evidence does not support. The six code overrides that existed only to resolve the affected
ID collisions were retired; the typed endpoint kinds now resolve those records.

## Reviewed records

All rows below changed from the old predicate to `aligned_with`.

| Source          | Target  | Endpoint kinds     | Evidence                                                                                                                 |
| --------------- | ------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| mosip           | openspp | project → project  | MOSIP participates in G2P and social protection interoperability conversations.                                          |
| mojaloop        | openspp | project → project  | Payment rails are part of social protection and cash transfer delivery.                                                  |
| dhis2           | openmrs | project → project  | Common OpenHIE health interoperability patterns.                                                                         |
| opencrvs        | mosip   | project → project  | Civil registration and foundational identity are complementary public digital infrastructure layers.                     |
| openimis        | openmrs | project → project  | Health financing and clinical records often interoperate in national health architectures.                               |
| rapidpro        | dhis2   | project → project  | Messaging workflows are commonly connected to public health data systems.                                                |
| openlmis        | openmrs | project → project  | Supply chain and clinical systems are often connected in public health deployments.                                      |
| odk             | dhis2   | project → project  | Field data collection workflows commonly feed national health reporting systems.                                         |
| opensrp         | dhis2   | project → project  | Frontline service workflows commonly interoperate with aggregate reporting systems.                                      |
| openfn          | opensrp | project → project  | OpenFn is used to orchestrate data exchange between frontline and reporting systems.                                     |
| openelis-global | openmrs | project → project  | Laboratory systems commonly interoperate with clinical record systems in public health architectures.                    |
| dhis2           | openhie | project → standard | DHIS2 is widely deployed within OpenHIE-style national health information exchange architectures.                        |
| openmrs         | openhie | project → standard | OpenMRS is a core clinical system frequently positioned within OpenHIE reference architectures.                          |
| openimis        | openhie | project → standard | openIMIS is commonly mapped into OpenHIE-aligned health financing and entitlement workflows.                             |
| rapidpro        | openhie | project → standard | RapidPro is frequently used alongside OpenHIE-aligned health messaging and outreach patterns.                            |
| bahmni          | openhie | project → standard | Bahmni deployments often align with OpenHIE-style interoperability patterns around facility systems and shared services. |
| openlmis        | openhie | project → standard | OpenLMIS is regularly treated as an OpenHIE-aligned supply-chain component in national digital health architectures.     |
| odk             | openhie | project → standard | ODK is often used as an OpenHIE-adjacent field data collection component in public health programmes.                    |
| gnu-health      | openhie | project → standard | GNU Health aligns with OpenHIE-style public health interoperability and shared health information exchange patterns.     |
| opensrp         | openhie | project → standard | OpenSRP is used in frontline and community health workflows that commonly sit within OpenHIE architectures.              |
| openfn          | openhie | project → standard | OpenFn supports interoperability and workflow orchestration across systems commonly assembled in OpenHIE-aligned stacks. |
| commcare        | openhie | project → standard | CommCare is often connected to OpenHIE-aligned frontline and reporting ecosystems in public health deployments.          |
| openelis-global | openhie | project → standard | OpenELIS Global is a laboratory component that fits naturally into OpenHIE reference architectures.                      |

## Result

| Item                       | Before | After |
| -------------------------- | -----: | ----: |
| `integrates_with` edges    |     11 |     0 |
| `participates_in` edges    |     12 |     0 |
| `aligned_with` edges       |     22 |    45 |
| Recorded edges             |     76 |    76 |
| Graph issues               |      0 |     0 |
| Code overrides             |     39 |    33 |
| Direction-unreviewed edges |     18 |     0 |

The last row follows from the change: `aligned_with` is symmetric, so those edges no longer appear
as “direction not reviewed”. The one remaining unreviewed directed edge, `dkan implements drupal`,
was marked `direction_reviewed: true` because “DKAN is built on Drupal” states the direction
explicitly. This is not a claim that every alignment is equally strong; strength and confidence
remain curator labels and should not be read as probabilities.

## What would restore a directed claim

A row can move back to `integrates_with` or `participates_in` when the record carries:

- a source URL and retrieval date in `provenance`;
- a named interface, data flow, deployment, membership or implementation record for that pair;
- a reviewer and review date (the current override format still lacks these fields);
- a `direction_reviewed: true` flag once the direction and evidence have both been checked.

Do not restore a directed predicate from a generic “commonly interoperate” statement. If the
evidence is a reference-architecture pattern rather than a deployment, keep `aligned_with`.

## Reproduce

```bash
npm run validate:data
npm run graph:generate
npm run audit:graph-parity
npm run audit:graph
npm run build
```

The review is a curation decision, not an automated inference. A reviewer can restore an individual
row by adding the source and evidence above; the graph and capabilities layers will pick it up from
`data/manual/relationships.yml`.
