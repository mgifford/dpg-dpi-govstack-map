# Community Health consolidation — 2026-12-08

Status: **implemented** for the project page and the label/assessment presentation. The underlying
assessment model, scores and API fields are unchanged.

## Before

A project page showed three related blocks:

1. the historical Open Care Commons label (score, band and nine score inputs);
2. a separate “Headline counts at this snapshot” definition list;
3. the provenance assessment panel with seven health dimensions and adoption.

The same signal could appear in more than one block, and the label selected the first listed
repository rather than the project-level primary repository. The page did not state the label
version next to the score.

## After

There is one Community Health section:

- **Score and measurements** — the versioned legacy label score and band, assessment coverage, snapshot
  freshness, and five headline measurements: commits, contributors, releases, issue closure and
  median first response. Each measurement carries its evidence state as text.
- **Legacy label score inputs** — the nine historical score inputs and points, in a disclosure with
  the label version and an explicit note that the assessment is authoritative for measurement state.
- **What the evidence covers** — the existing assessment dimensions with coverage, state, signal
  values, source/date/confidence, sample information, methods, limitations, conflicts and
  accessibility assessment details.
- **Ecosystem and adoption** — still a separate, labelled context section; it is not part of the
  health dimensions or a health score.
- **Limitations** — repository file checks are not audits; adoption is not health; a missing value is
  not zero.

The separate “Headline counts at this snapshot” block is removed. Its five measurements and the
measurement-window/last-push notes are migrated into the section.

## Repository selection

The legacy label now uses the same canonical repository identity and role priority as the
assessment. This means a documentation, deployment or auxiliary repository cannot become the
headline just because it was listed first. For Bebbo, the mobile application repository is the
primary repository; the CMS repository remains a separate component record.

## What did not change

- `COMMUNITY_LABEL_VERSION`, its signals, points and bands are unchanged.
- The assessment schema, dimension states, coverage rules and API fields are unchanged.
- Issue closure remains an all-time proportion; the display does not describe it as resolution.
- First-response sampling still excludes the issue author's own follow-up and bot comments, and
  reports sample size, window, unanswered issues and bot filtering.
- Stars, forks and downloads remain in the legacy score inputs and adoption context, not health
  dimensions.

## Verification

- `npm run audit:graph-browser` checks one consolidated section, five headline measurements, one
  legacy-score disclosure, no old headline section, one adoption heading and axe on the Chamilo page.
- `npm run audit:axe` covers Chamilo, Drupal, MOSIP, cQube and the no-repository project in light and
  dark schemes at 1280 and 320 px.
- Project pages pass axe best-practice rules, including the deployment table landmark fix.

## Remaining Phase 2 work

- Period-based issue closure is now collected and displayed alongside the all-time proportion. It
  uses the sampled issues created in the window and reports its own sample and limitations.
- The contributors-responsible-for-50% count is now collected and displayed when a repository
  snapshot has per-author commit counts. Existing snapshots show the dimension's existing
  concentration signal; the new count appears after the next collection. It still needs a retained
  history before trends can be shown.
- Add activity trends and new-versus-returning contributor history when retained snapshots exist.
- Decide whether the revised composite methodology should be developed now or after the technical
  profile layer; the legacy score is preserved until then.
- Add an explicit security evidence summary separate from the sustainability dimension if the
  assessment vocabulary needs one.
