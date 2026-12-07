# Community Health evidence gaps — 2026-12-07

Status: investigation plus P0 and P1 implementation. The P0 and P1 signals in this report are
implemented in the current branch; the remaining P2 items are not. This report inventories the signals that are still `not-measured`,
`unavailable` or heuristic after the provenance layer, what public sources could fill them, and what
each would cost.

Reproduce the counts with:

```bash
npm run audit:health-gaps
```

## Snapshot coverage

From `data/processed/atlas.json` at 2026-12-07:

| Item                                              |                      Count |
| ------------------------------------------------- | -------------------------: |
| Projects                                          |                        288 |
| Repository records                                | 185 (179 GitHub, 6 GitLab) |
| Projects with no repository record                |                        103 |
| Projects with issue counts read                   |                        159 |
| Issue closure measured as zero                    |                          9 |
| Projects with any contributors                    |                        185 |
| Projects with active contributors in 12 months    |                        170 |
| Legacy non-zero median response values, no sample |                         34 |
| Legacy zero median response placeholders          |                        254 |
| Accessibility assessments                         |                          0 |
| Open security advisory counts measured            |                          0 |
| OpenSSF Scorecard assessment signals measured     |                         50 |
| Top-contributor shares computed                   |                        144 |
| Open-issue age / stale counts measured            |                        179 |
| First-response medians measured                   |                         92 |
| Dependency SBOM + OSV scans                       |                        147 |
| Repositories with a vulnerable dependency package |                        131 |
| Contributor bot policy recorded                   |                        178 |
| Issue comment bot filtering recorded              |                        114 |
| Dependency freshness values that are heuristic    |                        288 |

Some of these gaps are cheap to close from calls the Atlas already makes. Others need new API
permissions, sampling, or human curation.

## P0 implemented in this branch

- **Top-contributor share** is computed from GitHub's existing `stats/contributors` response. The
  repository stores the share, the top author's commit count, the non-bot commit denominator, the
  author sample size and the number of `[bot]` accounts excluded.
- **Bot policy** excludes GitHub logins ending `[bot]` from the active-contributor and concentration
  samples. The all-time contributor count can still include bots; the signal says so.
- **OpenSSF Scorecard** is read from the public API, with the scorecard version and publication date
  in provenance. A missing scorecard is `not-measured`, not 0.
- The signals are in the assessment and CSV exports. `npm run health:enrich` populated the current
  snapshot for GitHub repositories; the monthly update keeps them current.

These changes do not filter issue counts, do not sample first responses, and do not add dependency
or advisory data.

## Gap inventory

### 1. Median first response time

**Now:** a sampled first-response median is measured for 92 GitHub repositories. Chamilo shows
**177.9 hours** from 31 of 50 sampled issues; 19 sampled issues had no response and are counted
separately. The legacy `median_issue_response_hours` field is still ignored: it is 0 for 254
projects where no sample was collected, and 34 curated values have no numerator, denominator,
sample period or bot filter.

**What is needed:** for a defined sample of issues, the time from issue creation to the first
comment by someone other than the issue author, with bots excluded. The result needs a sample size,
a sample window, a bot policy and a method.

**Possible sources:**

- GitHub GraphQL `Issue.comments` or `Issue.timelineItems` can return the first comments with
  `createdAt` and `author { __typename login }`; the `Bot` type and `[bot]` login suffix support
  bot filtering. See [GitHub GraphQL issues](https://docs.github.com/en/graphql/reference/issues)
  and the [Bot object](https://docs.github.com/en/graphql/reference/objects#bot).
- GitHub REST `GET /repos/{owner}/{repo}/issues/{issue_number}/comments` needs one request per
  issue. See [issue comments](https://docs.github.com/en/rest/issues/comments). That is too
  expensive for every issue across 179 repositories.
- GitLab issue notes can be read with
  `GET /projects/:id/issues/:iid/notes?order_by=created_at&sort=asc`; see the
  [GitLab Notes API](https://docs.gitlab.com/api/notes/).

**Recommended method:** sample the most recent 20–50 issues per repository in a defined 12-month
window. Fetch the first 5 comments per issue. If the first comment is the author's own, continue to
the next comment. Exclude `Bot` accounts and logins ending `[bot]`. If fewer than 10 issues have a
first non-author response, mark the signal `unavailable`.

Report the sample size, the exact issue window, how many comments were inspected, how many bots
were excluded, and the fact that recent issues are not a random sample. State `partial`, not
`measured`, because the sample is recent issues rather than all issues.

**Cost:** medium. Do a pilot on 10 repositories first and measure GraphQL points. Batching issue
comments through GraphQL aliases is possible, but the query must stay within
[GraphQL resource limits](https://docs.github.com/en/graphql/overview/resource-limitations). Cache
raw responses in `data/raw/` so a run is reproducible.

### 2. Bot filtering

**Now:** contributor counts and top-contributor shares exclude GitHub logins ending `[bot]` for 178
GitHub repositories. First-response comment samples exclude bot comments for 114 repositories.
Headline issue counts, closure rates and the stale-issue search still have no bot filter.

**Possible sources:**

- GitHub GraphQL exposes `author.__typename` and the `Bot` object; REST exposes `user.type` and
  logins ending `[bot]`.
- GitLab notes have a `system` flag for system-generated notes; bot accounts are not a distinct
  type, so the policy has to be a documented username rule.

**Recommended method:** define one policy for the whole Atlas: exclude GitHub `Bot` accounts and
logins ending `[bot]`; exclude GitLab system notes; record the policy string and the number of
excluded items. For contributor counts from GitHub's stats endpoint, only `author.login` is
available, so use the `[bot]` suffix and say that the GraphQL type was not available there.

**Cost:** low. It piggybacks on calls already made. It should be implemented before first-response
or top-contributor values are enabled, so the first published samples are filtered consistently.

### 3. Top-contributor share

**Now:** `contributor_concentration` is computed for 144 GitHub repositories as a `partial` signal
with a sample size, sample period, bot policy and top-author commits. `contributor_diversity_index`
remains `not-measured`; the legacy value was a tier-based placeholder, not a computed index.

**What is available:** `scripts/enrich-github.ts` already fetches
`GET /repos/{owner}/{repo}/stats/contributors`, which returns each author's login, total commits and
weekly commit counts. See [GitHub repository statistics](https://docs.github.com/en/rest/metrics/statistics).
The Atlas currently uses it only to count active contributors and then discards the per-author
distribution.

**Recommended method:** sum each author's commits in the last 52 weeks, divide the largest author's
total by the total commits by all authors, and record the share, the number of authors in the
sample, the bot policy and whether the statistics endpoint capped the author list. This is a real
concentration measure, not a diversity index. For GitLab, the contributors endpoint can give all-time
commit counts; mark the period as all-time and do not combine it with the GitHub 12-month figure
without saying so.

**Cost:** zero extra API calls for GitHub. High value for low effort. Implement with fixtures in
`tests/repo-signals.test.ts` and consume it in `contributorHealthSignals`.

### 4. New and returning contributors

**Now:** `contributors_new_returning` is `not-measured`.

**What is needed:** a contributor history. A single current snapshot cannot tell a new contributor
from someone who returned after a year away. The Atlas should not infer this from one total or from
a contributor-statistics response that may cap the author list.

**Recommended method:** start retaining a monthly contributor snapshot (login, first seen, last
seen, commits in the month) and compute new/returning after at least three months. Until then, keep
the signal `not-measured`. Do not infer it from the current contributor count.

**Cost:** low per month, but it needs a new history file and a retention rule. It cannot produce a
value on the first run.

### 5. Open issue age / stale issue count

**Now:** a stale-issue count is measured for 179 GitHub repositories. Chamilo has **174** open
issues with no update since 2026-06-10, out of 408 open issues.

**Possible sources:**

- GitHub GraphQL `search(query: "repo:owner/name is:issue is:open updated:<date", type: ISSUE)`
  returns `issueCount` without listing every issue. See
  [GitHub GraphQL search](https://docs.github.com/en/graphql/reference/queries#search).
- GitHub GraphQL `Repository.issues(states: OPEN)` with `createdAt`, `updatedAt` and
  `comments.totalCount` can support age percentiles, but needs pagination.
- GitLab issues support `updated_before` filters and issue statistics; see the
  [GitLab Issues API](https://docs.gitlab.com/api/issues/).

**Recommended method:** start with one count: open issues with no update in the last 180 days.
Record the cutoff date, the query, the count and the fact that bot-authored issues were not
excluded. A second phase can add median age and percentiles from a sampled issue list.

**Cost:** low to medium. One GraphQL search per repository, or a small number of aliased queries.
Respect the separate search rate limit.

### 6. Dependency freshness

**Now:** freshness is still a phase-one heuristic for all 288 projects. A separate measured signal
now reports SBOM packages with known OSV advisories for their exact versions: 147 repositories were
scanned, and 131 have at least one vulnerable package. That is not a freshness score.

**Possible sources:**

- GitHub dependency graph / SBOM: `GET /repos/{owner}/{repo}/dependency-graph/sbom` returns package
  URLs and versions. See [dependency graph SBOMs](https://docs.github.com/en/rest/dependency-graph/sboms).
- OSV can batch-query package versions and return known vulnerabilities; see the
  [OSV API](https://google.github.io/osv.dev/api/).
- Dependabot alerts are not a freshness measure; they are a vulnerability signal.

**Recommended method:** do not convert the heuristic into a measured freshness score. First add a
measured “dependency manifest present” signal (lockfile or manifest), then a separate
“known vulnerable dependency versions” signal from SBOM + OSV. Freshness (how far behind the latest
release a dependency is) needs ecosystem-specific registry calls and a policy for pre-1.0 and
pinned versions. That is a larger project.

**Cost:** high. Requires SBOM parsing, ecosystem handling and version comparison. Do not publish a
freshness percentage until the method is agreed.

### 7. Open security advisories

**Now:** 0 project-specific advisory counts. The new SBOM + OSV signal reports known vulnerable
dependency versions, which is not the same as a project's open Dependabot alerts. The sustainability
formula still gives no penalty when the project-advisory count is missing, and the signal says so.

**Possible sources:**

- GitHub Dependabot alerts: `GET /repos/{owner}/{repo}/dependabot/alerts`. Public repositories can
  use a token with `public_repo`; private security data needs `security_events`. See
  [Dependabot alerts](https://docs.github.com/en/rest/dependabot/alerts).
- OSV, from an SBOM, for package-level advisories.
- GitHub Advisory Database is global; it does not tell you which advisories affect one repository
  without matching dependencies.

**Recommended method:** add a separate token permission (`security-events: read`) or use a PAT with
`security_events`, fetch open Dependabot alerts per repository, and record severity counts. Keep the
existing `security_advisories_open` null when the call is not authorised or the repository is not
covered. Never turn a failed call into zero.

**Cost:** medium. One request per repository plus pagination, and a permissions change in
`.github/workflows/monthly-update.yml` (currently `contents: write` only).

### 8. OpenSSF Scorecard

**Now:** 50 projects have a measured Scorecard signal, from 51 repository results. The rest have no
published scorecard or no GitHub repository, so they remain `not-measured`.

**Possible source:** the public OpenSSF Scorecard API returns pre-calculated results for GitHub
repositories. See the [Scorecard REST API](https://github.com/ossf/scorecard#scorecard-rest-api)
and <https://api.scorecard.dev>. The weekly public scan omits a few checks because of API cost, which
must be stated.

**Recommended method:** one unauthenticated request per GitHub repository, cached; record the
score, the scorecard version/date, the checks included and any checks omitted. A 404 means “no
scorecard published”, not a zero.

**Cost:** low. 179 requests at most, no token, and a clear measured signal. This is the best
next candidate after top-contributor share.

### 9. Accessibility assessments

**Now:** 0 assessed; all 288 are `not-assessed`. That is correct. No public API can establish WCAG
conformance for a project.

**Possible sources:**

- A project's accessibility statement, VPAT/ACR, audit report or public conformance claim, with a
  URL and date.
- An automated scan of a defined set of pages, labelled `tested` with scope and known barriers.
- Manual review with assistive technology, which is the only way to support claims about real use.

**Recommended method:** create a curated intake file (for example
`data/manual/accessibility-assessments.yml`) with `assessment_status`, WCAG target and version,
scope, assistive technologies, evidence URL, assessment date and known barriers. Do not infer an
assessment from `ACCESSIBILITY.md`, repository activity or a scanned page count. If automated scans
are added, label them as automated and do not call them conformance.

**Cost:** high human effort. Start with a template and one or two reviewed projects; do not fill the
cohort by inference.

### 10. Map target size

**Now:** markers were grouped by coordinate and the interactive box was enlarged to 24×24. Dense
world-zoom markers can still overlap, so map pages remain outside the default axe route set.

**Possible sources/approaches:**

- Marker clustering at low zoom, with a cluster marker that is itself 24×24 and keyboard reachable.
- Screen-space grid clustering before adding markers.
- The list view remains the non-map alternative, but it does not remove the target-size requirement
  from the map.

The Leaflet project has an open discussion on exactly this constraint:
[Leaflet issue #7549](https://github.com/Leaflet/Leaflet/issues/7549). A clustering pattern is the
remaining fix. This is separate from Community Health.

## Recommended sequence

### P0 — implemented

1. **Top-contributor share** from the existing contributor statistics. No new requests. Done.
2. **Bot-filter policy** applied to contributor counts. Done for contributor signals; issue counts
   remain unfiltered.
3. **OpenSSF Scorecard** from the public API, cached, with “no scorecard published” distinct from 0.
   Done.

### P1 — implemented

4. **Stale open-issue count** (no update in 180 days) from GraphQL search. Done for 179 GitHub
   repositories.
5. **First-response sampling** on the 50 most recent issues per repository. Done for 92 repositories
   with a usable sample; issues with no response are counted separately.

### P2 — larger projects

6. **SBOM + OSV vulnerable versions** as a separate measured signal. Done for 147 repositories;
   dependency freshness remains a heuristic, and the two are not combined.
7. **Open security advisories** via Dependabot alerts with the required token permission.
8. **Accessibility assessment intake**, curated, never inferred.
9. **Contributor history snapshots** for new/returning contributors.
10. **Map marker clustering** for target-size.

## What not to do

- Do not convert a failed API call, a 404, or an absent data source into zero.
- Do not infer accessibility from `ACCESSIBILITY.md`, repository activity or a scanned page count.
- Do not call a recent-issue sample “all issues”; publish the sample size and window.
- Do not publish a 0-hour response time without a sample, a bot policy and a method.
- Do not compare GitHub 12-month contributor figures with GitLab all-time figures without saying so.
- Do not use Dependabot alert counts as a freshness score.
- Do not add a new composite score that hides missing dimensions.

## Acceptance criteria for the next collection work

1. Every new value has a state, source, retrieval date, method, confidence, sample information and
   limitations.
2. Every sample states its window, size, inclusion rule and bot policy.
3. Every unavailable source stays `not-measured` or `unavailable`; it is never 0.
4. A first-response value is `partial` with a stated recent-issue sample, or `unavailable` without
   one.
5. Accessibility values require a recorded assessment with a URL and date.
6. A dependency or advisory signal does not claim coverage it does not have.
7. The HTML, JSON and CSV parity check is extended for every new field.
8. Axe and 320 px checks pass on the changed routes.

## Reproduce

```bash
npm run audit:health-gaps
```

The script reads `data/processed/atlas.json`, validates it with the schema and prints the counts
above. It makes no network calls and writes no files.
