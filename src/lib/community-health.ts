/**
 * Community Health provenance and quality layer.
 *
 * The Atlas has always shown a few repository counts and six 0–100 estimates. This module keeps
 * those legacy values but explains, for every signal, what was measured, how, when, on what
 * sample, and what the value does not prove. It never turns a missing value into zero.
 *
 * It is deliberately evidence-first:
 * - `measured` means a source observed the value.
 * - `partial` means the evidence only covers part of the concept, or is a documented proxy.
 * - `not-measured` / `not-assessed` / `unavailable` mean there is no value, and that is shown.
 * - `stale` keeps an old value and its actual date.
 * - `conflicting` means sources disagree and the Atlas refuses to average them.
 *
 * Adoption (deployments, standards, DPG status, ecosystem reach) is included as context but is
 * never counted as a Community Health dimension and never presented as health, safety, security,
 * clinical suitability or accessibility.
 */
import { normaliseRepositoryUrl, repositoryRolePriority } from "./repository.js";
import {
  communityHealthAssessmentSchema,
  communityHealthSignalSchema,
  deriveMaturityScores,
  type AccessibilityAssessment,
  type CommunityHealthAssessment,
  type CommunityHealthCoverage,
  type CommunityHealthDimension,
  type CommunityHealthDimensionKey,
  type CommunityHealthSignal,
  type CommunityHealthState,
  type Project,
  type Repository
} from "./schema";

/** Changes when the meaning, dimensions, states or sample rules change. */
export const COMMUNITY_HEALTH_ASSESSMENT_VERSION = "2026-12-07";

/** A monthly snapshot is expected. After this many days it is still shown, but labelled stale. */
export const STALE_AFTER_DAYS = 45;

const DAY_MS = 24 * 60 * 60 * 1000;

export const COMMUNITY_HEALTH_STATE_LABELS: Record<CommunityHealthState, string> = {
  measured: "Measured",
  partial: "Partial evidence",
  "not-measured": "Not measured",
  "not-assessed": "Not assessed",
  "not-applicable": "Not applicable",
  stale: "Stale snapshot",
  conflicting: "Conflicting values",
  unavailable: "Unavailable"
};

export const COMMUNITY_HEALTH_STATE_DEFINITIONS: Record<CommunityHealthState, string> = {
  measured: "A source directly observed the value, with a method and retrieval date.",
  partial:
    "Some evidence exists, but it covers only part of the concept, uses a documented proxy, or has incomplete coverage.",
  "not-measured": "The Atlas has not collected a value. It is not zero.",
  "not-assessed": "No assessment was performed. This is not a failed assessment.",
  "not-applicable": "The measure does not apply to this record.",
  stale: "A value exists but the snapshot is older than the freshness policy. Its date is shown.",
  conflicting:
    "Two sources or fields disagree. The Atlas shows the conflict instead of averaging it.",
  unavailable: "The source could not provide the value, or the value cannot be computed from it."
};

export const COMMUNITY_HEALTH_DIMENSION_LABELS: Record<CommunityHealthDimensionKey, string> = {
  activity: "Activity",
  responsiveness: "Responsiveness",
  contributor_health: "Contributor health",
  sustainability: "Sustainability",
  governance: "Governance",
  documentation: "Documentation",
  accessibility: "Accessibility",
  adoption: "Ecosystem and adoption"
};

const HEALTH_DIMENSIONS: CommunityHealthDimensionKey[] = [
  "activity",
  "responsiveness",
  "contributor_health",
  "sustainability",
  "governance",
  "documentation",
  "accessibility"
];

export interface AssessmentOptions {
  /** Reference time for freshness. Tests pass a fixed date. */
  referenceDate?: Date;
}

interface SignalInput {
  metric: string;
  label: string;
  dimension: CommunityHealthDimensionKey;
  value?: number | string | null;
  display: string;
  state?: CommunityHealthState;
  source: string;
  source_url?: string | null;
  retrieved_at?: string | null;
  method: string;
  confidence?: "high" | "medium" | "low" | "unknown";
  sample_size?: number | null;
  sample?: CommunityHealthSignal["sample"];
  limitations?: string[];
  conflicts?: string[];
  coverage?: CommunityHealthCoverage | null;
  accessibility?: AccessibilityAssessment | null;
  notes?: string;
}

function dateOnly(value: string | null | undefined): string | null {
  return value ? value.slice(0, 10) : null;
}

function daysBetween(from: string, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - Date.parse(from)) / DAY_MS));
}

function isStale(retrievedAt: string | null | undefined, referenceDate: Date): boolean {
  if (!retrievedAt || Number.isNaN(Date.parse(retrievedAt))) return false;
  return daysBetween(retrievedAt, referenceDate) > STALE_AFTER_DAYS;
}

function count(value: number): string {
  return value.toLocaleString("en");
}

function joinOr(value: string[], fallback: string): string {
  return value.length > 0 ? value.join(", ") : fallback;
}

function repositorySource(repository: Repository): string {
  if (repository.platform === "github") return "GitHub API";
  try {
    return `GitLab API (${new URL(repository.url).hostname})`;
  } catch {
    return "GitLab API";
  }
}

function repositoryRetrievedAt(repository: Repository): string | null {
  return repository.provenance?.url?.[0]?.retrieved_at ?? null;
}

function projectFieldSource(project: Project, field: string, fallback = "Atlas dataset"): string {
  return project.provenance?.[field]?.at(-1)?.source ?? fallback;
}

function projectFieldRetrievedAt(project: Project, field: string): string {
  return project.provenance?.[field]?.at(-1)?.retrieved_at ?? project.last_updated;
}

function issueCountsWereRead(project: Project): boolean {
  return (
    project.community_health.issue_closure_rate != null &&
    (project.provenance?.issue_closure_rate?.length ?? 0) > 0
  );
}

function accessibilityAssessmentOf(project: Project): AccessibilityAssessment {
  if (project.accessibility_assessment) {
    const record = project.accessibility_assessment;
    if (record.assessment_status !== "not-assessed") return record;
  }
  return {
    assessment_status: "not-assessed",
    wcag_target: null,
    scope: null,
    assistive_technologies: [],
    evidence_url: null,
    assessment_date: null,
    known_barriers: [],
    score: null
  };
}

function accessibilityWasAssessed(project: Project): boolean {
  return accessibilityAssessmentOf(project).assessment_status !== "not-assessed";
}

/**
 * Add the stale label without losing the value or its date. Stale only applies to signals that
 * carry a value; a missing value stays missing.
 */
function buildSignal(input: SignalInput, referenceDate: Date): CommunityHealthSignal {
  const state = input.state ?? "not-measured";
  const hasValue = input.value !== null && input.value !== undefined && input.value !== "";
  let nextState = state;
  let display = input.display;
  const limitations = [...(input.limitations ?? [])];

  if (
    hasValue &&
    (state === "measured" || state === "partial") &&
    isStale(input.retrieved_at, referenceDate)
  ) {
    nextState = "stale";
    display = `${display} (stale snapshot: checked ${dateOnly(input.retrieved_at)})`;
    limitations.push(
      `The snapshot is older than ${STALE_AFTER_DAYS} days. The value may have changed since ${dateOnly(input.retrieved_at)}.`
    );
  }

  return communityHealthSignalSchema.parse({
    metric: input.metric,
    label: input.label,
    dimension: input.dimension,
    value: input.value ?? null,
    display,
    state: nextState,
    source: input.source,
    source_url: input.source_url ?? null,
    retrieved_at: input.retrieved_at ?? null,
    method: input.method,
    confidence: input.confidence ?? "unknown",
    sample_size: input.sample_size ?? null,
    sample: input.sample ?? null,
    limitations,
    conflicts: input.conflicts ?? [],
    coverage: input.coverage ?? null,
    accessibility: input.accessibility ?? null,
    notes: input.notes ?? ""
  });
}

function coverageOf(signals: CommunityHealthSignal[]): CommunityHealthCoverage {
  const measured = signals.filter((signal) => signal.state === "measured").length;
  const partial = signals.filter(
    (signal) =>
      signal.state === "partial" || signal.state === "stale" || signal.state === "conflicting"
  ).length;
  const missing = signals.filter((signal) =>
    ["not-measured", "not-assessed", "not-applicable", "unavailable"].includes(signal.state)
  ).length;
  const total = Math.max(1, signals.length);
  const label =
    measured === total
      ? `${measured} of ${total} signals measured`
      : `${measured} of ${total} signals measured; ${partial} partial, ${missing} not measured`;
  return { measured, partial, missing, total, label };
}

function summarizeDimensionState(signals: CommunityHealthSignal[]): CommunityHealthState {
  if (signals.some((signal) => signal.state === "conflicting")) return "conflicting";
  if (signals.some((signal) => signal.state === "stale")) return "stale";
  if (signals.every((signal) => signal.state === "not-assessed")) return "not-assessed";
  if (signals.every((signal) => signal.state === "not-applicable")) return "not-applicable";
  if (
    signals.every((signal) =>
      ["not-measured", "not-assessed", "not-applicable", "unavailable"].includes(signal.state)
    )
  ) {
    return "not-measured";
  }
  if (signals.every((signal) => signal.state === "measured")) return "measured";
  return "partial";
}

function dimension(
  key: CommunityHealthDimensionKey,
  signals: CommunityHealthSignal[],
  inCommunityHealth = true
): CommunityHealthDimension {
  const coverage = coverageOf(signals);
  const state = summarizeDimensionState(signals);
  if (state === "not-assessed") {
    coverage.label = `0 of ${coverage.total} signals assessed; not assessed`;
  }
  return {
    key,
    label: COMMUNITY_HEALTH_DIMENSION_LABELS[key],
    state,
    summary: coverage.label,
    coverage,
    in_community_health: inCommunityHealth,
    signals
  };
}

function periodFor(repository: Repository): {
  start: string | null;
  end: string | null;
  label: string;
} {
  const end = dateOnly(repositoryRetrievedAt(repository));
  const start =
    end == null ? null : dateOnly(new Date(Date.parse(end) - 365 * DAY_MS).toISOString());
  return {
    start,
    end,
    label: start && end ? `${start} to ${end}` : "Snapshot date unavailable"
  };
}

function activitySignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const health = project.community_health;

  if (!repository) {
    const curated = project.maturity_scores_basis === "curated";
    const how = curated
      ? "Curated phase-one estimate recorded in the Atlas. No repository snapshot was available at the last update."
      : "No repository snapshot was available, so this was not counted.";
    const source = curated ? "Atlas manual seed" : "Atlas dataset";
    const retrieved = curated ? project.last_updated : null;
    const limitations = [
      "A missing repository snapshot does not show that the project has no activity.",
      ...(curated
        ? ["The value is a phase-one estimate and has not been refreshed from a repository."]
        : [])
    ];
    return [
      signal({
        metric: "commits_last_12_months",
        label: "Commits in the last 12 months",
        dimension: "activity",
        value: curated ? health.commits_last_12_months : null,
        display: curated
          ? `${count(health.commits_last_12_months)} (manual phase-one estimate)`
          : "Not measured — no repository snapshot",
        state: curated ? "partial" : "not-measured",
        source,
        retrieved_at: retrieved,
        method: how,
        confidence: curated ? "low" : "unknown",
        limitations
      }),
      signal({
        metric: "contributors_last_12_months",
        label: "Contributors in the last 12 months",
        dimension: "activity",
        value: curated ? health.contributors_last_12_months : null,
        display: curated
          ? `${count(health.contributors_last_12_months)} (manual phase-one estimate)`
          : "Not measured — no repository snapshot",
        state: curated ? "partial" : "not-measured",
        source,
        retrieved_at: retrieved,
        method: how,
        confidence: curated ? "low" : "unknown",
        limitations
      }),
      signal({
        metric: "releases_last_12_months",
        label: "Releases in the last 12 months",
        dimension: "activity",
        value: curated ? health.releases_last_12_months : null,
        display: curated
          ? `${count(health.releases_last_12_months)} (manual phase-one estimate)`
          : "Not measured — no repository snapshot",
        state: curated ? "partial" : "not-measured",
        source,
        retrieved_at: retrieved,
        method: how,
        confidence: curated ? "low" : "unknown",
        limitations
      }),
      signal({
        metric: "last_commit_date",
        label: "Last commit date",
        dimension: "activity",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available, so no last push date was read.",
        confidence: "unknown",
        limitations
      }),
      signal({
        metric: "measurement_window",
        label: "Measurement window",
        dimension: "activity",
        value: null,
        display: "Not measured",
        state: "not-measured",
        source: "Atlas assessment",
        method: "A 12-month window cannot be set without a repository snapshot date.",
        confidence: "unknown"
      }),
      signal({
        metric: "activity_score",
        label: "Activity score",
        dimension: "activity",
        value: curated ? project.activity_score : null,
        display: curated
          ? `${project.activity_score}/100 (manual phase-one estimate)`
          : "Not measured — no repository snapshot",
        state: curated ? "partial" : "not-measured",
        source: curated ? "Atlas manual seed" : "Atlas dataset",
        retrieved_at: curated ? projectFieldRetrievedAt(project, "activity_score") : null,
        method:
          "Phase-one composite of commits, releases and issue closure. Without a repository snapshot the inputs are curated estimates, not measurements.",
        confidence: curated ? "low" : "unknown",
        coverage: {
          measured: 0,
          partial: curated ? 2 : 0,
          missing: 1,
          total: 3,
          label: curated
            ? "0 of 3 inputs measured; 2 curated estimates; issue closure not measured"
            : "0 of 3 inputs measured"
        },
        limitations: [
          "This score is not a popularity or quality ranking.",
          "Without a repository snapshot, the score cannot be refreshed or checked against the project."
        ]
      })
    ];
  }

  const source = repositorySource(repository);
  const retrieved = repositoryRetrievedAt(repository);
  const period = periodFor(repository);
  const windowLabel =
    period.start && period.end ? `${period.start} to ${period.end}` : "window unavailable";

  const signals: CommunityHealthSignal[] = [
    signal({
      metric: "commits_last_12_months",
      label: "Commits in the last 12 months",
      dimension: "activity",
      value: health.commits_last_12_months,
      display: `${count(health.commits_last_12_months)} commits`,
      state: "measured",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        repository.platform === "github"
          ? "Sum of weekly commits for the last 52 weeks from GitHub's commit-activity statistics (default branch)."
          : "Commits returned by the forge's commits API for the 365 days before the snapshot, up to the page cap.",
      confidence: "medium",
      sample_size: 52,
      sample: {
        size: 52,
        numerator: null,
        denominator: null,
        period: { start: period.start, end: period.end },
        period_label: windowLabel,
        bot_filtering: "not recorded"
      },
      limitations: [
        "Bots are not identified or excluded unless the forge's statistics already do so.",
        "GitHub statistics can lag while the forge computes them, and count the default branch.",
        "Commits are not a measure of contributor health, quality, security or sustainability."
      ]
    }),
    signal({
      metric: "contributors_last_12_months",
      label: "Contributors in the last 12 months",
      dimension: "activity",
      value: health.contributors_last_12_months,
      display: `${count(health.contributors_last_12_months)} contributors`,
      state: "measured",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        repository.platform === "github"
          ? "Distinct author accounts with at least one commit in the 365 days before the snapshot, from GitHub contributor statistics."
          : "Distinct author names or emails with at least one commit in the 365 days before the snapshot.",
      confidence: "medium",
      sample_size: health.contributors_last_12_months,
      sample: {
        size: health.contributors_last_12_months,
        numerator: null,
        denominator: null,
        period: { start: period.start, end: period.end },
        period_label: windowLabel,
        bot_filtering: "not recorded"
      },
      limitations: [
        "Bots are not identified or excluded.",
        "Deleted or unlinked accounts, and commits with no author identity, are not counted.",
        "A contributor count alone is not a sustainability signal."
      ]
    }),
    signal({
      metric: "releases_last_12_months",
      label: "Releases in the last 12 months",
      dimension: "activity",
      value: health.releases_last_12_months,
      display: `${count(health.releases_last_12_months)} releases`,
      state: "measured",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        "Tagged releases published in the 365 days before the snapshot, read from the forge's releases API (first 50 releases).",
      confidence: "medium",
      sample_size: 50,
      sample: {
        size: 50,
        numerator: null,
        denominator: null,
        period: { start: period.start, end: period.end },
        period_label: windowLabel,
        bot_filtering: "not recorded"
      },
      limitations: [
        "Releases published outside the forge, such as app stores or package registries, are not counted.",
        "A release is not evidence of support, security or fitness for public-sector use."
      ]
    }),
    signal({
      metric: "last_commit_date",
      label: "Last commit date",
      dimension: "activity",
      value: repository.latest_commit,
      display: repository.latest_commit
        ? new Date(repository.latest_commit).toISOString().slice(0, 10)
        : "Not measured",
      state: repository.latest_commit ? "measured" : "not-measured",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        "The forge's pushed_at / last_activity_at value: the last push to any branch, which is close to but not always the last commit.",
      confidence: "medium",
      limitations: [
        "A push can be a merge, a bot or a force-push and does not show whether the change was reviewed.",
        "This is not the last commit on the default branch."
      ]
    }),
    signal({
      metric: "measurement_window",
      label: "Measurement window",
      dimension: "activity",
      value: windowLabel,
      display: windowLabel,
      state: period.start && period.end ? "measured" : "unavailable",
      source: "Atlas assessment",
      retrieved_at: retrieved,
      method:
        "The 12-month window is counted back from the repository snapshot date, not from the page build date.",
      confidence: "high",
      sample: {
        size: 52,
        numerator: null,
        denominator: null,
        period: { start: period.start, end: period.end },
        period_label: windowLabel,
        bot_filtering: "not recorded"
      }
    })
  ];

  const closureRead = issueCountsWereRead(project);
  const curated = project.maturity_scores_basis === "curated";
  signals.push(
    signal({
      metric: "activity_score",
      label: "Activity score",
      dimension: "activity",
      value: project.activity_score,
      display: curated
        ? `${project.activity_score}/100 (curated phase-one score)`
        : `${project.activity_score}/100 (phase-one composite; coverage below)`,
      state: curated ? "partial" : closureRead ? "measured" : "partial",
      source: curated ? "Atlas manual seed" : "Atlas scoring formula",
      retrieved_at: curated
        ? projectFieldRetrievedAt(project, "activity_score")
        : project.last_updated,
      method: curated
        ? "Curated phase-one score. The monthly update refreshes repository facts but does not replace a curated score with a formula result."
        : "Phase-one composite: commits weighted up to 50 points, releases up to 25, and issue closure up to 25. The score is not a popularity or quality ranking.",
      confidence: curated ? "low" : closureRead ? "medium" : "low",
      coverage: curated
        ? {
            measured: 0,
            partial: 3,
            missing: 0,
            total: 3,
            label: "0 of 3 inputs measured; 3 curated estimates"
          }
        : {
            measured: closureRead ? 3 : 2,
            partial: closureRead ? 0 : 1,
            missing: 0,
            total: 3,
            label: closureRead
              ? "3 of 3 inputs measured"
              : "2 of 3 inputs measured; issue closure is not measured"
          },
      limitations: [
        "The score measures repository activity, not the health of the community, the quality of the software or its fitness for public-sector use.",
        "The issue-closure input is all-time, not restricted to the 12-month window.",
        ...(curated
          ? [
              "The score is a curated estimate and was not recomputed from the current repository snapshot."
            ]
          : [])
      ]
    })
  );

  return signals;
}

function responsivenessSignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const health = project.community_health;
  const legacyResponse = health.median_issue_response_hours;
  const medianUnavailable = signal({
    metric: "median_issue_response_hours",
    label: "Median first response time",
    dimension: "responsiveness",
    value: null,
    display:
      legacyResponse === 0
        ? "Unavailable — the legacy 0-hour value is a placeholder, not a measurement"
        : "Unavailable — no first-response sample was collected",
    state: "unavailable",
    source: "Atlas dataset",
    retrieved_at: repository ? repositoryRetrievedAt(repository) : null,
    method:
      "No first-response timestamps, sample size or bot filter were collected. A zero-hour response time is not reported without those.",
    confidence: "unknown",
    limitations: [
      "A zero can be a data artifact. This value does not mean instant response.",
      "Response time is not resolution time and does not measure the quality of a reply."
    ]
  });

  if (!repository) {
    return [
      signal({
        metric: "issues_open",
        label: "Open issues",
        dimension: "responsiveness",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      }),
      signal({
        metric: "issues_closed",
        label: "Closed issues",
        dimension: "responsiveness",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      }),
      signal({
        metric: "issues_opened_period",
        label: "Issues opened in the period",
        dimension: "responsiveness",
        value: null,
        display: "Not measured — only all-time totals are stored",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "The Atlas stores all-time open and closed totals, not issue-opened events inside the 12-month window.",
        confidence: "unknown"
      }),
      signal({
        metric: "issues_closed_period",
        label: "Issues closed in the period",
        dimension: "responsiveness",
        value: null,
        display: "Not measured — only all-time totals are stored",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "The Atlas stores all-time open and closed totals, not issue-closed events inside the 12-month window.",
        confidence: "unknown"
      }),
      signal({
        metric: "issue_closure_rate",
        label: "Issue closure rate",
        dimension: "responsiveness",
        value: null,
        display: "Not measured — no issue counts were read",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No numerator or denominator was available, so no percentage is shown.",
        confidence: "unknown"
      }),
      medianUnavailable,
      signal({
        metric: "open_issue_age",
        label: "Open issue age or stale issue count",
        dimension: "responsiveness",
        value: null,
        display: "Not measured",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No issue-age snapshot was collected.",
        confidence: "unknown"
      }),
      signal({
        metric: "bot_filtering",
        label: "Bot filtering",
        dimension: "responsiveness",
        value: null,
        display: "Not recorded for issue metrics",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "Issue counts, closure rate and response time have no bot filter. Contributor bot filtering, if any, is recorded under Contributor health.",
        confidence: "unknown"
      })
    ];
  }

  const source = repositorySource(repository);
  const retrieved = repositoryRetrievedAt(repository);
  const period = periodFor(repository);
  const countsRead = issueCountsWereRead(project);
  const open = repository.open_issues;
  const closed = repository.closed_issues;
  const total = open + closed;
  const rate = countsRead ? project.community_health.issue_closure_rate : null;
  const responseMedian = repository.issue_response_median_hours;
  const responseSampled = repository.issue_response_issues_sampled;
  const responseNo = repository.issue_response_no_response;
  const responseBots = repository.issue_response_bots_excluded;
  const responseStart = repository.issue_response_period_start;
  const responseEnd = repository.issue_response_period_end;
  const responsePolicy =
    "GitHub Bot accounts and logins ending [bot] excluded from the comment sample; issue counts are not filtered";
  const responsePeriodLabel = `Issues created ${responseStart ?? "window start unknown"} to ${responseEnd ?? "snapshot date"}; ${count(responseSampled ?? 0)} sampled; ${count(responseNo ?? 0)} with no response`;

  const medianSignal =
    responseMedian != null
      ? signal({
          metric: "median_issue_response_hours",
          label: "Median first response time",
          dimension: "responsiveness",
          value: responseMedian,
          display: `${responseMedian} hours median first response (${count(repository.issue_response_sample_size ?? 0)} of ${count(responseSampled ?? 0)} sampled issues had a response; ${count(responseNo ?? 0)} had none; ${count(responseBots ?? 0)} bot comments excluded)`,
          state: "partial",
          source: "GitHub GraphQL issue sample",
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "First non-author, non-bot comment for the 50 most recent issues created in the 365 days before the snapshot. The median is over issues that received a response.",
          confidence: "medium",
          sample_size: repository.issue_response_sample_size ?? null,
          sample: {
            size: repository.issue_response_sample_size ?? null,
            numerator: repository.issue_response_sample_size ?? null,
            denominator: responseSampled ?? null,
            period: { start: responseStart, end: responseEnd },
            period_label: responsePeriodLabel,
            bot_filtering: responsePolicy
          },
          limitations: [
            "The sample is the 50 most recent issues, not all issues or a random sample.",
            "Issues with no response are counted separately, not treated as 0-hour responses.",
            "Response time is not resolution time and does not measure the quality of a reply.",
            "Only logins ending [bot] and GitHub's Bot type were excluded from the comment sample."
          ]
        })
      : responseSampled != null
        ? signal({
            metric: "median_issue_response_hours",
            label: "Median first response time",
            dimension: "responsiveness",
            value: null,
            display: `No first response found in ${count(responseSampled)} sampled issues (${count(responseNo ?? 0)} had none)`,
            state: "unavailable",
            source: "GitHub GraphQL issue sample",
            source_url: repository.url,
            retrieved_at: retrieved,
            method:
              "The first-response sample found no non-author, non-bot comment in the sampled issues.",
            confidence: "unknown",
            sample_size: 0,
            sample: {
              size: 0,
              numerator: 0,
              denominator: responseSampled,
              period: { start: responseStart, end: responseEnd },
              period_label: responsePeriodLabel,
              bot_filtering: responsePolicy
            },
            limitations: [
              "No median is reported because no sampled issue had a first response.",
              "This does not mean the project never responds; the sample is recent issues only."
            ]
          })
        : medianUnavailable;
  const staleCount = repository.stale_open_issue_count;
  const staleCutoff = repository.stale_issue_cutoff;
  const staleSignal =
    staleCount != null
      ? signal({
          metric: "open_issue_age",
          label: "Open issues with no update in 180 days",
          dimension: "responsiveness",
          value: staleCount,
          display: `${count(staleCount)} open issues with no update since ${staleCutoff} (out of ${count(open)} open)`,
          state: "partial",
          source: "GitHub GraphQL search",
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "Open issues returned by GitHub search with updated:<cutoff; pull requests excluded by is:issue. Bot-authored issues are not filtered.",
          confidence: "high",
          sample_size: open,
          sample: {
            size: open,
            numerator: staleCount,
            denominator: open,
            period: { start: null, end: period.end },
            period_label: `Open issues on ${period.end ?? "the snapshot date"}`,
            bot_filtering: "not applied"
          },
          limitations: [
            "The count covers GitHub issues only; GitLab and other issue trackers are not included.",
            "Bot-authored issues are not filtered.",
            "An old issue may still be intentionally open; age is not by itself a failure."
          ]
        })
      : signal({
          metric: "open_issue_age",
          label: "Open issue age or stale issue count",
          dimension: "responsiveness",
          value: null,
          display: "Not measured",
          state: "not-measured",
          source,
          retrieved_at: retrieved,
          method: "No issue-age snapshot was collected.",
          confidence: "unknown",
          limitations: [
            "The Atlas cannot say whether old issues are ignored or intentionally kept open."
          ]
        });
  const issueBotSignal =
    responseSampled != null
      ? signal({
          metric: "bot_filtering",
          label: "Bot filtering",
          dimension: "responsiveness",
          value:
            "Comment sample excludes GitHub Bot accounts and logins ending [bot]; issue counts and stale-issue search are not filtered",
          display: "Comment sample filtered; issue counts not filtered",
          state: "partial",
          source: "GitHub GraphQL API",
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "The first-response sample skips bot comments. Issue counts, closure rate and the stale-issue search do not apply a bot filter.",
          confidence: "medium",
          limitations: [
            "Only logins ending [bot] and GitHub's Bot type were excluded from comments.",
            "Automated accounts and issues may remain in the all-time issue counts."
          ]
        })
      : signal({
          metric: "bot_filtering",
          label: "Bot filtering",
          dimension: "responsiveness",
          value: null,
          display: "Not recorded for issue metrics",
          state: "not-measured",
          source,
          retrieved_at: retrieved,
          method:
            "Issue counts, closure rate and response time are not bot-filtered. Contributor counts exclude logins ending [bot]; see Contributor health.",
          confidence: "unknown",
          limitations: [
            "Automated accounts and issues may be included in every issue number above.",
            "The contributor bot policy does not apply to issue counts."
          ]
        });

  const openSignal = signal({
    metric: "issues_open",
    label: "Open issues",
    dimension: "responsiveness",
    value: open,
    display: countsRead
      ? `${count(open)} open issues (all time)`
      : `${count(open)} open issues (forge count; may include pull requests)`,
    state: countsRead ? "measured" : "partial",
    source,
    source_url: repository.url,
    retrieved_at: retrieved,
    method: countsRead
      ? "GitHub GraphQL issues(states:OPEN), intended to exclude pull requests."
      : "The forge's open_issues_count. GitHub's REST count includes open pull requests.",
    confidence: countsRead ? "high" : "low",
    sample_size: countsRead ? total : null,
    sample: {
      size: countsRead ? total : null,
      numerator: countsRead ? open : null,
      denominator: countsRead ? total : null,
      period: { start: null, end: period.end },
      period_label: `All issues recorded through ${period.end ?? "the snapshot date"}`,
      bot_filtering: "not recorded"
    },
    limitations: [
      "This is an all-time count, not a count restricted to the 12-month window.",
      "Bot and automated issues are not filtered.",
      ...(countsRead ? [] : ["Pull requests may be included in this count."])
    ]
  });

  const closedSignal = signal({
    metric: "issues_closed",
    label: "Closed issues",
    dimension: "responsiveness",
    value: countsRead ? closed : null,
    display: countsRead
      ? `${count(closed)} closed issues (all time)`
      : "Not measured — closed issue counts were not read",
    state: countsRead ? "measured" : "not-measured",
    source,
    source_url: repository.url,
    retrieved_at: retrieved,
    method: countsRead
      ? "GitHub GraphQL issues(states:CLOSED), intended to exclude pull requests."
      : "The forge did not provide closed issue counts.",
    confidence: countsRead ? "high" : "unknown",
    sample_size: countsRead ? total : null,
    sample: {
      size: countsRead ? total : null,
      numerator: countsRead ? closed : null,
      denominator: countsRead ? total : null,
      period: { start: null, end: period.end },
      period_label: `All issues recorded through ${period.end ?? "the snapshot date"}`,
      bot_filtering: "not recorded"
    },
    limitations: [
      "This is an all-time count, not a count restricted to the 12-month window.",
      "Closed does not mean resolved, valid, or answered well.",
      "Bot and automated issues are not filtered."
    ]
  });

  const openedPeriodSignal = signal({
    metric: "issues_opened_period",
    label: "Issues opened in the period",
    dimension: "responsiveness",
    value: null,
    display: "Not measured — only all-time totals are stored",
    state: "not-measured",
    source,
    retrieved_at: retrieved,
    method:
      "The Atlas stores all-time open and closed totals, not issue-opened events inside the 12-month window.",
    confidence: "unknown",
    limitations: ["The all-time totals below cannot be converted into a period count."]
  });

  const closedPeriodSignal = signal({
    metric: "issues_closed_period",
    label: "Issues closed in the period",
    dimension: "responsiveness",
    value: null,
    display: "Not measured — only all-time totals are stored",
    state: "not-measured",
    source,
    retrieved_at: retrieved,
    method:
      "The Atlas stores all-time open and closed totals, not issue-closed events inside the 12-month window.",
    confidence: "unknown",
    limitations: ["The all-time totals below cannot be converted into a period count."]
  });

  const closureSignal = signal({
    metric: "issue_closure_rate",
    label: "Issue closure rate",
    dimension: "responsiveness",
    value: rate,
    display:
      rate == null
        ? "Not measured — no issue counts were read"
        : `${Math.round(rate * 100)}% (${count(closed)} of ${count(total)} issues, all time)`,
    state: rate == null ? "not-measured" : "partial",
    source,
    source_url: repository.url,
    retrieved_at: retrieved,
    method:
      "Closed issues divided by open plus closed issues, using all-time forge counts. The denominator and numerator are shown.",
    confidence: rate == null ? "unknown" : "medium",
    sample_size: rate == null ? null : total,
    sample:
      rate == null
        ? null
        : {
            size: total,
            numerator: closed,
            denominator: total,
            period: { start: null, end: period.end },
            period_label: `All issues recorded through ${period.end ?? "the snapshot date"}`,
            bot_filtering: "not recorded"
          },
    limitations: [
      "The period is all-time, not the 12-month activity window.",
      "Bot and automated issues are not filtered.",
      "A high closure rate can reflect closing stale or invalid issues, not responsiveness.",
      "Pull requests are intended to be excluded, but this was not independently verified."
    ]
  });

  const periodClosure =
    repository.issue_closure_period_rate == null ||
    repository.issue_closure_period_closed == null ||
    repository.issue_closure_period_sampled == null
      ? null
      : signal({
          metric: "issue_closure_period_rate",
          label: "Issue closure in the sampled period",
          dimension: "responsiveness",
          value: repository.issue_closure_period_rate,
          display: `${count(repository.issue_closure_period_closed)} of ${count(
            repository.issue_closure_period_sampled
          )} sampled issues created in the period were closed (${Math.round(
            repository.issue_closure_period_rate * 100
          )}%)`,
          state: "partial",
          source,
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "Issues are the latest sample created in the window (not a random sample). State is read at the snapshot; a closed issue is not necessarily resolved.",
          confidence: "medium",
          sample_size: repository.issue_closure_period_sampled,
          sample: {
            size: repository.issue_closure_period_sampled,
            numerator: repository.issue_closure_period_closed,
            denominator: repository.issue_closure_period_sampled,
            period: {
              start: repository.issue_closure_period_start,
              end: repository.issue_closure_period_end
            },
            period_label: `Sampled issues created ${repository.issue_closure_period_start ?? "window start"} to ${repository.issue_closure_period_end ?? "snapshot date"}`,
            bot_filtering: "not applied to issue states"
          },
          limitations: [
            "This is a period sample, not the all-time closure proportion.",
            "The sample is the latest issues created in the window, not a random or complete sample.",
            "Closed does not mean resolved, valid, or answered well.",
            "Bot and automated issues are not filtered."
          ]
        });

  return [
    openSignal,
    closedSignal,
    openedPeriodSignal,
    closedPeriodSignal,
    closureSignal,
    ...(periodClosure ? [periodClosure] : []),
    medianSignal,
    staleSignal,
    issueBotSignal
  ];
}

function contributorHealthSignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  if (!repository) {
    return [
      signal({
        metric: "contributors_total",
        label: "Total contributors",
        dimension: "contributor_health",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      }),
      signal({
        metric: "contributors_active_period",
        label: "Active contributors in the period",
        dimension: "contributor_health",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      }),
      signal({
        metric: "contributor_concentration",
        label: "Top-contributor share",
        dimension: "contributor_health",
        value: null,
        display: "Not measured",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "Per-contributor commit counts were not collected, so concentration cannot be computed.",
        confidence: "unknown"
      }),
      signal({
        metric: "contributor_diversity_index",
        label: "Contributor diversity index",
        dimension: "contributor_health",
        value: null,
        display: "Not measured — the legacy tier value is not used",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "The legacy 0–1 value was assigned from contributor-count tiers, not computed from the distribution of commits.",
        confidence: "unknown",
        notes: `Legacy value in the dataset: ${project.community_health.contributor_diversity_index}.`
      }),
      signal({
        metric: "contributors_new_returning",
        label: "New and returning contributors",
        dimension: "contributor_health",
        value: null,
        display: "Not measured",
        state: "not-measured",
        source: "Atlas dataset",
        method:
          "The Atlas does not retain contributor histories, so new versus returning cannot be separated.",
        confidence: "unknown"
      })
    ];
  }

  const source = repositorySource(repository);
  const retrieved = repositoryRetrievedAt(repository);
  const period = periodFor(repository);
  const active = project.community_health.contributors_last_12_months;
  const botFiltered = repository.bots_excluded != null;
  const botsExcluded = repository.bots_excluded ?? 0;
  const botPolicy = botFiltered
    ? "GitHub logins ending [bot] excluded; GitHub's GraphQL Bot type is not available in the statistics response"
    : "not recorded";
  const botNote =
    botFiltered && botsExcluded > 0
      ? `; ${count(botsExcluded)} bot account${botsExcluded === 1 ? "" : "s"} excluded`
      : "";

  const concentration =
    repository.top_contributor_share == null
      ? signal({
          metric: "contributor_concentration",
          label: "Top-contributor share",
          dimension: "contributor_health",
          value: null,
          display: "Not measured",
          state: "not-measured",
          source,
          retrieved_at: retrieved,
          method:
            "Per-contributor commit counts were not available for the 12-month window, so concentration cannot be computed.",
          confidence: "unknown",
          limitations: [
            "The Atlas cannot show whether one person or organisation dominates the project."
          ]
        })
      : signal({
          metric: "contributor_concentration",
          label: "Top-contributor share",
          dimension: "contributor_health",
          value: repository.top_contributor_share,
          display: `${Math.round(repository.top_contributor_share * 100)}% of commits came from the top contributor (${count(repository.contributor_sample_size ?? 0)} authors${botNote})`,
          state: "partial",
          source,
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "Each author's commits in the 365 days before the snapshot, from GitHub contributor statistics; the largest author's total is divided by all non-bot commits. This is a concentration measure, not a diversity index.",
          confidence: "medium",
          sample_size: repository.contributor_sample_size ?? null,
          sample: {
            size: repository.contributor_sample_size ?? null,
            numerator:
              repository.top_contributor_commits ??
              (repository.contributor_commit_total != null
                ? Math.round(repository.contributor_commit_total * repository.top_contributor_share)
                : null),
            denominator: repository.contributor_commit_total ?? null,
            period: { start: period.start, end: period.end },
            period_label: period.label,
            bot_filtering: botPolicy
          },
          limitations: [
            "The statistics endpoint may cap the author list, so the share can be a lower bound on concentration.",
            "Commits are not reviews, issue responses or decision-making influence.",
            ...(botFiltered
              ? [
                  "Only logins ending [bot] were excluded; AI or automation accounts with ordinary logins remain."
                ]
              : ["Bots and automated accounts were not filtered."])
          ]
        });

  const contributorsForHalf =
    repository.contributors_for_half == null
      ? null
      : signal({
          metric: "contributors_for_half",
          label: "Contributors responsible for 50% of commits",
          dimension: "contributor_health",
          value: repository.contributors_for_half,
          display: `${count(repository.contributors_for_half)} ${
            repository.contributors_for_half === 1 ? "contributor accounts" : "contributors account"
          } for at least half of commits in the last 12 months (${count(
            repository.contributor_sample_size ?? 0
          )} authors${botNote})`,
          state: "partial",
          source,
          source_url: repository.url,
          retrieved_at: retrieved,
          method:
            "Authors are sorted by commits in the 365 days before the snapshot; the count needed to reach at least 50% of all non-bot commits is reported.",
          confidence: "medium",
          sample_size: repository.contributor_sample_size ?? null,
          sample: {
            size: repository.contributor_sample_size ?? null,
            numerator: repository.contributors_for_half,
            denominator: repository.contributor_sample_size ?? null,
            period: { start: period.start, end: period.end },
            period_label: period.label,
            bot_filtering: botPolicy
          },
          limitations: [
            "The statistics endpoint may cap the author list, so the count can be a lower bound on concentration.",
            "Commits are not reviews, issue responses or decision-making influence.",
            ...(botFiltered
              ? [
                  "Only logins ending [bot] were excluded; AI or automation accounts with ordinary logins remain."
                ]
              : ["Bots and automated accounts were not filtered."])
          ]
        });

  return [
    signal({
      metric: "contributors_total",
      label: "Total contributors",
      dimension: "contributor_health",
      value: repository.contributors,
      display: `${count(repository.contributors)} contributor accounts (all time)`,
      state: "partial",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        "Contributor accounts reported by the forge, all time. The Atlas reads up to 500, so larger counts are a lower bound.",
      confidence: "medium",
      sample_size: repository.contributors,
      sample: {
        size: repository.contributors,
        numerator: null,
        denominator: null,
        period: { start: null, end: period.end },
        period_label: `All contributors recorded through ${period.end ?? "the snapshot date"}`,
        bot_filtering: botFiltered
          ? "not applied to the all-time count; [bot] logins excluded from the 12-month sample"
          : "not recorded"
      },
      limitations: [
        "The count is capped at 500 accounts.",
        ...(botFiltered
          ? [
              "The all-time count can include bot accounts; only the 12-month active and concentration samples exclude [bot] logins."
            ]
          : ["Bots and automated accounts are not filtered."]),
        "A raw contributor count alone is not a sustainability signal."
      ]
    }),
    signal({
      metric: "contributors_active_period",
      label: "Active contributors in the period",
      dimension: "contributor_health",
      value: active,
      display: `${count(active)} contributors in the last 12 months (also shown under Activity)${botNote}`,
      state: "measured",
      source,
      source_url: repository.url,
      retrieved_at: retrieved,
      method:
        "Distinct author accounts with at least one commit in the 365 days before the snapshot.",
      confidence: "medium",
      sample_size: active,
      sample: {
        size: active,
        numerator: null,
        denominator: null,
        period: { start: period.start, end: period.end },
        period_label: period.label,
        bot_filtering: botPolicy
      },
      limitations: [
        botFiltered
          ? "Only logins ending [bot] were excluded; other automation accounts remain."
          : "Bots are not filtered.",
        "Deleted or unlinked accounts are not counted."
      ]
    }),
    concentration,
    ...(contributorsForHalf ? [contributorsForHalf] : []),
    signal({
      metric: "contributor_diversity_index",
      label: "Contributor diversity index",
      dimension: "contributor_health",
      value: null,
      display: "Not measured — the legacy tier value is not used",
      state: "not-measured",
      source,
      retrieved_at: retrieved,
      method:
        "The legacy 0–1 value was assigned from contributor-count tiers, not computed from the distribution of commits.",
      confidence: "unknown",
      notes: `Legacy value in the dataset: ${project.community_health.contributor_diversity_index}.`,
      limitations: [
        "Top-contributor share is reported separately; a real diversity index has not been agreed."
      ]
    }),
    signal({
      metric: "contributors_new_returning",
      label: "New and returning contributors",
      dimension: "contributor_health",
      value: null,
      display: "Not measured",
      state: "not-measured",
      source,
      retrieved_at: retrieved,
      method:
        "The Atlas does not retain contributor histories, so new versus returning cannot be separated.",
      confidence: "unknown"
    })
  ];
}

function sustainabilitySignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const health = project.community_health;
  const curated = project.maturity_scores_basis === "curated";
  const stewardSource = projectFieldSource(project, "steward_organizations");
  const stewardRetrieved = projectFieldRetrievedAt(project, "steward_organizations");
  const fundingSource = projectFieldSource(project, "funding_model");
  const fundingRetrieved = projectFieldRetrievedAt(project, "funding_model");
  const dependencyRetrieved = curated
    ? projectFieldRetrievedAt(project, "activity_score")
    : projectFieldRetrievedAt(project, "community_health");
  const sbomPackageCount = repository?.sbom_package_count ?? null;
  const vulnerablePackages = repository?.vulnerable_dependency_packages ?? null;
  const vulnerableAdvisories = repository?.vulnerable_dependency_advisories ?? null;
  const dependencyScanChecked = repository?.dependency_scan_checked_at ?? null;

  const signals: CommunityHealthSignal[] = [];

  signals.push(
    signal({
      metric: "steward_organizations",
      label: "Steward organisation",
      dimension: "sustainability",
      value:
        project.steward_organizations.length > 0 ? project.steward_organizations.join(", ") : null,
      display:
        project.steward_organizations.length > 0
          ? joinOr(project.steward_organizations, "Not recorded")
          : "Not recorded",
      state: project.steward_organizations.length > 0 ? "partial" : "not-measured",
      source: stewardSource,
      retrieved_at: project.steward_organizations.length > 0 ? stewardRetrieved : null,
      method:
        "Declared steward organisations in the project record. They were not verified against the organisations' own governance pages.",
      confidence: project.steward_organizations.length > 0 ? "medium" : "unknown",
      limitations:
        project.steward_organizations.length > 0
          ? ["A named steward does not show that the organisation actively maintains the project."]
          : ["A missing steward record does not mean the project has no steward."]
    })
  );

  const fundingKnown = project.funding_model !== "unknown" && project.funding_model.trim() !== "";
  signals.push(
    signal({
      metric: "funding_model",
      label: "Funding model",
      dimension: "sustainability",
      value: fundingKnown ? project.funding_model : null,
      display: fundingKnown ? `${project.funding_model} (declared)` : "Not recorded",
      state: fundingKnown ? "partial" : "not-measured",
      source: fundingSource,
      retrieved_at: fundingKnown ? fundingRetrieved : null,
      method:
        "Declared funding model in the project record. It is not a funding amount, a funding commitment or evidence of financial resilience.",
      confidence: fundingKnown ? "low" : "unknown",
      limitations: [
        "A funding model label does not show whether funding is current, sufficient or diversified."
      ]
    })
  );

  if (repository) {
    signals.push(
      signal({
        metric: "maintainer_capacity",
        label: "Maintainer capacity",
        dimension: "sustainability",
        value: repository.bus_factor,
        display: `Bus-factor proxy: ${repository.bus_factor}`,
        state: "partial",
        source: repositorySource(repository),
        source_url: repository.url,
        retrieved_at: repositoryRetrievedAt(repository),
        method:
          "Bus-factor proxy assigned from contributor-count tiers. It is not a named maintainer count and is not verified against release or review activity.",
        confidence: "low",
        limitations: [
          "A contributor count is not a maintainer count.",
          "The proxy does not show who can review, release, or respond to security reports."
        ]
      }),
      signal({
        metric: "release_cadence",
        label: "Release cadence",
        dimension: "sustainability",
        value: repository.release_frequency,
        display: `${count(health.releases_last_12_months)} releases in 12 months (${repository.release_frequency.toFixed(1)} per month)`,
        state: "measured",
        source: repositorySource(repository),
        source_url: repository.url,
        retrieved_at: repositoryRetrievedAt(repository),
        method: "Releases published in the 12 months before the snapshot, divided by 12.",
        confidence: "medium",
        limitations: ["A regular cadence does not show that releases are supported or secure."]
      })
    );
  } else {
    signals.push(
      signal({
        metric: "maintainer_capacity",
        label: "Maintainer capacity",
        dimension: "sustainability",
        value: project.maintainers.length > 0 ? project.maintainers.join(", ") : null,
        display: project.maintainers.length > 0 ? joinOr(project.maintainers, "") : "Not measured",
        state: project.maintainers.length > 0 ? "partial" : "not-measured",
        source: projectFieldSource(project, "maintainers"),
        retrieved_at: projectFieldRetrievedAt(project, "maintainers"),
        method:
          "Named maintainer groups in the project record. No repository snapshot was available to verify them.",
        confidence: "low"
      }),
      signal({
        metric: "release_cadence",
        label: "Release cadence",
        dimension: "sustainability",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No release data was read.",
        confidence: "unknown"
      })
    );
  }

  const advisories = health.security_advisories_open;
  const advisoriesMeasured =
    advisories != null && (project.provenance?.security_advisories_open?.length ?? 0) > 0;
  signals.push(
    signal({
      metric: "security_advisories_open",
      label: "Open security advisories",
      dimension: "sustainability",
      value: advisoriesMeasured ? advisories : null,
      display: advisoriesMeasured
        ? `${count(advisories ?? 0)} open advisories (measured)`
        : "Not measured — no public advisory feed was read",
      state: advisoriesMeasured ? "measured" : "not-measured",
      source: advisoriesMeasured
        ? projectFieldSource(project, "security_advisories_open")
        : "Atlas dataset",
      retrieved_at: advisoriesMeasured
        ? projectFieldRetrievedAt(project, "security_advisories_open")
        : null,
      method:
        "Open security advisories read from a public advisory source. Zero is shown only when a source measured zero.",
      confidence: advisoriesMeasured ? "medium" : "unknown",
      limitations: [
        "No project-specific advisory feed is read, so most records have no advisory count.",
        "A missing advisory count is not evidence that there are zero advisories.",
        "SBOM + OSV vulnerable dependency packages are reported separately and are not a substitute for project-specific advisories."
      ]
    }),
    signal({
      metric: "dependency_freshness",
      label: "Dependency freshness",
      dimension: "sustainability",
      value: health.dependency_freshness,
      display: `${health.dependency_freshness}/100 (phase-one heuristic)`,
      state: "partial",
      source: "Atlas phase-one heuristic",
      retrieved_at: dependencyRetrieved,
      method:
        "Phase-one heuristic from repository activity and documentation signals. A separate signal now reads the SBOM and OSV, but this score itself is not a dependency audit.",
      confidence: "low",
      limitations: [
        "This is not a dependency audit and does not show whether dependencies are supported or fresh.",
        "Vulnerable dependency packages are reported separately; do not read this score as a vulnerability count."
      ]
    }),
    signal({
      metric: "vulnerable_dependencies",
      label: "Vulnerable dependency packages",
      dimension: "sustainability",
      value: sbomPackageCount != null ? vulnerablePackages : null,
      display:
        sbomPackageCount == null
          ? "Not measured — no dependency SBOM was scanned"
          : vulnerablePackages == null
            ? "Unavailable — SBOM found but OSV scan did not complete"
            : `${count(vulnerablePackages)} of ${count(sbomPackageCount)} SBOM packages have known OSV advisories (${count(vulnerableAdvisories ?? 0)} advisories)`,
      state:
        sbomPackageCount == null
          ? "not-measured"
          : vulnerablePackages == null
            ? "unavailable"
            : "measured",
      source: sbomPackageCount == null ? "Atlas dataset" : "GitHub dependency graph SBOM + OSV API",
      source_url: repository?.url ?? null,
      retrieved_at: dependencyScanChecked,
      method:
        "Packages with purls from GitHub's dependency-graph SBOM are queried against OSV for the exact version in the SBOM. Counts are packages with at least one advisory and unique advisory ids.",
      confidence: sbomPackageCount == null ? "unknown" : "medium",
      sample_size: sbomPackageCount,
      sample:
        sbomPackageCount == null
          ? null
          : {
              size: sbomPackageCount,
              numerator: vulnerablePackages,
              denominator: sbomPackageCount,
              period: { start: null, end: dependencyScanChecked },
              period_label: `SBOM scanned ${dependencyScanChecked ?? "date unknown"}`,
              bot_filtering: "not applicable"
            },
      limitations: [
        "Only packages with purls are queried; packages without a purl are not covered.",
        "The SBOM can include development, test and build dependencies that are not deployed.",
        "OSV matches the exact version in the SBOM; a vulnerable dependency does not by itself mean the project is exploitable.",
        "This is not a dependency-freshness score and not project-specific Dependabot alerts."
      ]
    }),
    signal({
      metric: "openssf_scorecard",
      label: "OpenSSF Scorecard",
      dimension: "sustainability",
      value: health.openssf_scorecard,
      display:
        health.openssf_scorecard == null
          ? "Not measured — no scorecard result was read"
          : `${health.openssf_scorecard}/10`,
      state: health.openssf_scorecard == null ? "not-measured" : "measured",
      source: health.openssf_scorecard == null ? "Atlas dataset" : "OpenSSF Scorecard API",
      retrieved_at:
        health.openssf_scorecard == null
          ? null
          : projectFieldRetrievedAt(project, "openssf_scorecard"),
      method:
        health.openssf_scorecard == null
          ? "No OpenSSF Scorecard result was collected."
          : "Public OpenSSF Scorecard API result for the repository. The scorecard version and publication date are recorded in the project provenance.",
      confidence: health.openssf_scorecard == null ? "unknown" : "medium",
      limitations: [
        "A scorecard covers repository security practices, not the whole project or its deployments.",
        "The public weekly scan may omit checks such as CI-Tests, Contributors and Dependency-Update-Tool."
      ]
    })
  );

  const maturity = project.maturity_scores?.sustainability.score;
  const conflicts =
    maturity != null && Math.abs(maturity - project.sustainability_score) > 5
      ? [
          `sustainability_score = ${project.sustainability_score}`,
          `maturity_scores.sustainability.score = ${maturity}`
        ]
      : [];
  // Governance, documentation and onboarding composites live in their own dimensions. Build their
  // coverage from this dimension's inputs without duplicating the composite signals themselves.
  const inputStates = [
    { state: project.community_health.governance_maturity > 0 ? "partial" : "not-measured" },
    { state: project.community_health.documentation_quality > 0 ? "partial" : "not-measured" },
    { state: project.community_health.onboarding_quality > 0 ? "partial" : "not-measured" },
    { state: health.dependency_freshness > 0 ? "partial" : "not-measured" },
    { state: advisoriesMeasured ? "measured" : "not-measured" }
  ] as const;
  const measuredInputs = inputStates.filter((item) => item.state === "measured").length;
  const partialInputs = inputStates.filter((item) => item.state === "partial").length;
  const missingInputs = inputStates.filter((item) => item.state === "not-measured").length;

  signals.push(
    signal({
      metric: "sustainability_score",
      label: "Sustainability score",
      dimension: "sustainability",
      value: conflicts.length > 0 ? null : project.sustainability_score,
      display:
        conflicts.length > 0
          ? `Conflicting values: ${conflicts.join(" and ")}`
          : curated
            ? `${project.sustainability_score}/100 (curated phase-one score)`
            : `${project.sustainability_score}/100 (phase-one composite)`,
      state: conflicts.length > 0 ? "conflicting" : "partial",
      source: curated ? "Atlas manual seed" : "Atlas scoring formula",
      retrieved_at: curated
        ? projectFieldRetrievedAt(project, "sustainability_score")
        : project.last_updated,
      method: curated
        ? "Curated phase-one sustainability score. The monthly update refreshes repository facts but does not replace a curated score with a formula result."
        : "Weighted phase-one composite: governance 25%, documentation 20%, onboarding 20%, dependency freshness 20%, minus up to 20 points for open security advisories.",
      confidence: conflicts.length > 0 ? "unknown" : "low",
      conflicts,
      coverage: curated
        ? {
            measured: 0,
            partial: 4,
            missing: 1,
            total: 5,
            label: "0 of 5 inputs measured; 4 curated/heuristic, 1 not measured"
          }
        : {
            measured: measuredInputs,
            partial: partialInputs,
            missing: missingInputs,
            total: inputStates.length,
            label: `${measuredInputs} of ${inputStates.length} inputs measured; ${partialInputs} heuristic, ${missingInputs} not measured`
          },
      limitations: [
        "Most inputs are phase-one heuristics, not direct measurements.",
        "The formula gives no penalty when security advisories are unmeasured. A missing count is not evidence of zero advisories.",
        "Three of the four weighted inputs are shown as partial evidence in the governance and documentation dimensions."
      ]
    })
  );

  return signals;
}

function governanceSignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const curated = project.maturity_scores_basis === "curated";
  const licenceSource = projectFieldSource(project, "licenses");
  const licenceRetrieved = projectFieldRetrievedAt(project, "licenses");
  const repositoryLicence = repository?.license ?? "";
  const declaredLicences = project.licenses;
  const licenceConflict =
    repositoryLicence &&
    declaredLicences.length > 0 &&
    !declaredLicences.some(
      (licence) =>
        licence.toLowerCase() === repositoryLicence.toLowerCase() ||
        repositoryLicence.toLowerCase().includes(licence.toLowerCase())
    );
  const signals: CommunityHealthSignal[] = [
    signal({
      metric: "licence",
      label: "Licence and licence evidence",
      dimension: "governance",
      value: licenceConflict ? null : declaredLicences.join(", ") || null,
      display: licenceConflict
        ? `Conflicting values: record says ${declaredLicences.join(", ")}; repository says ${repositoryLicence}`
        : declaredLicences.length > 0
          ? `${declaredLicences.join(", ")} (declared)`
          : "Not recorded",
      state: licenceConflict
        ? "conflicting"
        : declaredLicences.length > 0
          ? "partial"
          : "not-measured",
      source: licenceSource,
      retrieved_at: declaredLicences.length > 0 ? licenceRetrieved : null,
      method:
        "Licence identifiers declared in the project record, compared with the licence the forge detects. No legal review was performed.",
      confidence: licenceConflict ? "unknown" : declaredLicences.length > 0 ? "medium" : "unknown",
      conflicts: licenceConflict
        ? [
            `project.licenses = ${declaredLicences.join(", ")}`,
            `repository.license = ${repositoryLicence}`
          ]
        : [],
      limitations: [
        "A declared licence is not a legal review, and it does not show that every file is covered."
      ]
    })
  ];

  if (repository) {
    const source = repositorySource(repository);
    const retrieved = repositoryRetrievedAt(repository);
    signals.push(
      signal({
        metric: "code_of_conduct",
        label: "Code of conduct",
        dimension: "governance",
        value: repository.code_of_conduct ? "Present" : "Not found",
        display: repository.code_of_conduct
          ? "Present at the repository root or community folder"
          : "Not found",
        state: "measured",
        source,
        source_url: repository.url,
        retrieved_at: retrieved,
        method:
          "File presence check for CODE_OF_CONDUCT at the root, .github/ (.gitlab/) or docs/.",
        confidence: "high",
        limitations: [
          "File presence does not show that the code is enforced or that reports are handled."
        ]
      }),
      signal({
        metric: "security_policy",
        label: "Security policy",
        dimension: "governance",
        value: repository.security_policy ? "Present" : "Not found",
        display: repository.security_policy
          ? "Present at the repository root or community folder"
          : "Not found",
        state: "measured",
        source,
        source_url: repository.url,
        retrieved_at: retrieved,
        method: "File presence check for SECURITY.md at the root, .github/ (.gitlab/) or docs/.",
        confidence: "high",
        limitations: ["File presence does not show that reports are acknowledged or fixed."]
      })
    );
  } else {
    signals.push(
      signal({
        metric: "code_of_conduct",
        label: "Code of conduct",
        dimension: "governance",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      }),
      signal({
        metric: "security_policy",
        label: "Security policy",
        dimension: "governance",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      })
    );
  }

  const governanceModelKnown =
    project.governance_model.trim() !== "" && project.governance_model !== "unknown";
  signals.push(
    signal({
      metric: "public_decision_process",
      label: "Public decision process",
      dimension: "governance",
      value: null,
      display: "Not measured",
      state: "not-measured",
      source: "Atlas dataset",
      method:
        "The Atlas does not collect decision records, meeting notes or voting records, so it cannot show whether decisions are public.",
      confidence: "unknown"
    }),
    signal({
      metric: "roadmap_or_release_policy",
      label: "Roadmap or release policy",
      dimension: "governance",
      value: null,
      display: "Not measured",
      state: "not-measured",
      source: "Atlas dataset",
      method: "No roadmap or release-policy evidence was collected.",
      confidence: "unknown"
    }),
    signal({
      metric: "trademark_or_foundation_stewardship",
      label: "Trademark or foundation stewardship",
      dimension: "governance",
      value: governanceModelKnown ? project.governance_model : null,
      display: governanceModelKnown ? `${project.governance_model} (declared)` : "Not recorded",
      state: governanceModelKnown ? "partial" : "not-measured",
      source: projectFieldSource(project, "governance_model"),
      retrieved_at: governanceModelKnown
        ? projectFieldRetrievedAt(project, "governance_model")
        : null,
      method:
        "Declared governance model and steward organisations. Trademark ownership and legal stewardship were not verified.",
      confidence: governanceModelKnown ? "low" : "unknown",
      limitations: [
        "A governance label is not evidence of a foundation, trademark policy or community control."
      ]
    })
  );

  const inputSignals = signals.filter((item) =>
    [
      "licence",
      "code_of_conduct",
      "security_policy",
      "public_decision_process",
      "roadmap_or_release_policy",
      "trademark_or_foundation_stewardship"
    ].includes(item.metric)
  );
  const coverage = coverageOf(inputSignals);
  signals.push(
    signal({
      metric: "governance_maturity",
      label: "Governance maturity",
      dimension: "governance",
      value: project.community_health.governance_maturity,
      display: `${project.community_health.governance_maturity}/100 (phase-one heuristic)`,
      state: "partial",
      source: "Atlas phase-one heuristic",
      retrieved_at: curated
        ? projectFieldRetrievedAt(project, "activity_score")
        : projectFieldRetrievedAt(project, "community_health"),
      method:
        "Phase-one heuristic assigned from registry owner type and the presence of governance files. It is not a direct assessment of decision-making.",
      confidence: "low",
      coverage,
      limitations: [
        "The score does not show whether decisions are public, whether contributors can appeal, or who holds the trademark.",
        "A high score can come from documents that exist but are not used."
      ]
    })
  );

  return signals;
}

function documentationSignals(
  project: Project,
  repository: Repository | undefined,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const curated = project.maturity_scores_basis === "curated";
  const docsPresent = project.documentation_urls.length > 0;
  const source = projectFieldSource(project, "documentation_urls");
  const retrieved = projectFieldRetrievedAt(project, "documentation_urls");
  const signals: CommunityHealthSignal[] = [
    signal({
      metric: "user_documentation",
      label: "User documentation",
      dimension: "documentation",
      value: docsPresent ? project.documentation_urls.join(", ") : null,
      display: docsPresent
        ? `${project.documentation_urls.length} documentation link${project.documentation_urls.length === 1 ? "" : "s"} recorded`
        : "No documentation link recorded",
      state: docsPresent ? "partial" : "not-measured",
      source: docsPresent ? source : "Atlas dataset",
      source_url: docsPresent ? project.documentation_urls[0] : null,
      retrieved_at: docsPresent ? retrieved : null,
      method:
        "A documentation URL is recorded in the project record. The Atlas did not review the content, completeness or freshness.",
      confidence: docsPresent ? "low" : "unknown",
      limitations: [
        "A link does not show that user documentation exists, is current, or covers the deployed version.",
        "The project may publish documentation elsewhere."
      ]
    }),
    signal({
      metric: "administrator_documentation",
      label: "Administrator documentation",
      dimension: "documentation",
      value: null,
      display: "Not measured",
      state: "not-measured",
      source: "Atlas dataset",
      method: "The Atlas does not distinguish administrator documentation from user documentation.",
      confidence: "unknown"
    }),
    signal({
      metric: "api_documentation",
      label: "API documentation",
      dimension: "documentation",
      value: null,
      display: "Not measured",
      state: "not-measured",
      source: "Atlas dataset",
      method: "No API documentation evidence was collected.",
      confidence: "unknown"
    })
  ];

  if (repository) {
    signals.push(
      signal({
        metric: "onboarding_material",
        label: "Onboarding material",
        dimension: "documentation",
        value: repository.contributing_guidelines ? "Present" : "Not found",
        display: repository.contributing_guidelines
          ? "Contributing guide present"
          : "Contributing guide not found",
        state: "measured",
        source: repositorySource(repository),
        source_url: repository.url,
        retrieved_at: repositoryRetrievedAt(repository),
        method: "File presence check for CONTRIBUTING or publiccode.yml.",
        confidence: "high",
        limitations: ["File presence does not show that the guide is current or useful."]
      })
    );
  } else {
    signals.push(
      signal({
        metric: "onboarding_material",
        label: "Onboarding material",
        dimension: "documentation",
        value: null,
        display: "Not measured — no repository snapshot",
        state: "not-measured",
        source: "Atlas dataset",
        method: "No repository snapshot was available.",
        confidence: "unknown"
      })
    );
  }

  const inputSignals = signals.filter((item) =>
    [
      "user_documentation",
      "administrator_documentation",
      "api_documentation",
      "onboarding_material"
    ].includes(item.metric)
  );
  signals.push(
    signal({
      metric: "documentation_quality",
      label: "Documentation quality",
      dimension: "documentation",
      value: project.community_health.documentation_quality,
      display: `${project.community_health.documentation_quality}/100 (phase-one heuristic)`,
      state: "partial",
      source: "Atlas phase-one heuristic",
      retrieved_at: curated
        ? projectFieldRetrievedAt(project, "activity_score")
        : projectFieldRetrievedAt(project, "community_health"),
      method:
        "Phase-one heuristic from whether documentation links and a contributing guide exist. The content was not reviewed.",
      confidence: "low",
      coverage: coverageOf(inputSignals),
      limitations: [
        "The score does not show whether documentation is accurate, current, translated or accessible.",
        "A documentation link is not the same as complete user, administrator and API documentation."
      ]
    })
  );

  return signals;
}

function accessibilitySignals(
  project: Project,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const assessment = accessibilityAssessmentOf(project);
  const assessed = assessment.assessment_status !== "not-assessed";
  const legacy = project.accessibility_score;
  const maturityScore = project.maturity_scores?.accessibility.score;
  const legacyParts = [
    legacy > 0 ? `accessibility_score ${legacy}` : null,
    maturityScore != null ? `maturity_scores.accessibility ${maturityScore}` : null
  ].filter((part): part is string => part != null);
  const legacyNote =
    legacyParts.length > 0
      ? `Legacy phase-one values (${legacyParts.join(", ")}) have no assessment record behind them and are not displayed as an assessment.`
      : "The legacy accessibility_score is a placeholder, not an assessment.";

  if (!assessed) {
    return [
      signal({
        metric: "accessibility",
        label: "Accessibility assessment",
        dimension: "accessibility",
        value: null,
        display: "Not assessed",
        state: "not-assessed",
        source: "Atlas manual curation",
        source_url: null,
        retrieved_at: null,
        method:
          "No accessibility audit, conformance report, or public self-declaration was found for this project.",
        confidence: "unknown",
        accessibility: assessment,
        limitations: [
          "A missing accessibility statement does not establish inaccessibility.",
          "ACCESSIBILITY.md presence is not WCAG conformance, and a missing file is not a failed audit.",
          "Repository file checks do not test assistive technology, keyboard use, zoom or reading order."
        ],
        notes: legacyNote
      })
    ];
  }

  const assessedBy = assessment.assessment_status;
  const score = assessment.score ?? null;
  const hasScore = score != null;
  const confidence = assessedBy === "self-declared" ? "medium" : "high";
  const assessedByLabel =
    assessedBy === "self-declared"
      ? "Self-declared"
      : assessedBy === "third-party-audited"
        ? "Third-party-audited"
        : "Tested";
  return [
    signal({
      metric: "accessibility",
      label: "Accessibility assessment",
      dimension: "accessibility",
      value: score,
      display: hasScore
        ? `${score}/100 from a ${assessedBy} assessment`
        : `${assessedByLabel} assessment recorded; no numeric score reported`,
      state: assessedBy === "self-declared" || !hasScore ? "partial" : "measured",
      source: "Project accessibility assessment",
      source_url: assessment.evidence_url,
      retrieved_at: assessment.assessment_date,
      method: `Assessment status: ${assessedBy}. WCAG target: ${assessment.wcag_target}. Scope: ${assessment.scope}. Assistive technologies: ${
        assessment.assistive_technologies.length > 0
          ? assessment.assistive_technologies.join(", ")
          : "not recorded"
      }.`,
      confidence,
      sample_size: null,
      accessibility: assessment,
      limitations: [
        "An assessment covers the pages, workflows and assistive technologies in its scope, not the whole product.",
        "A self-declared assessment is not third-party verified.",
        ...(hasScore
          ? []
          : [
              "No numeric score was reported, so the legacy accessibility_score is not used as the assessment result."
            ]),
        ...(assessment.known_barriers.length > 0
          ? [`Known barriers: ${assessment.known_barriers.join("; ")}.`]
          : [])
      ]
    })
  ];
}

function adoptionSignals(
  project: Project,
  signal: (input: SignalInput) => CommunityHealthSignal
): CommunityHealthSignal[] {
  const deploymentSource = projectFieldSource(project, "deployment_countries");
  const deploymentRetrieved = projectFieldRetrievedAt(project, "deployment_countries");
  const standardsRetrieved = projectFieldRetrievedAt(project, "standards_alignment");
  const ecosystemConflict = false;

  return [
    signal({
      metric: "deployment_countries",
      label: "Deployment breadth",
      dimension: "adoption",
      value: project.deployment_countries.length > 0 ? project.deployment_countries.length : null,
      display: `${count(project.deployment_countries.length)} countries (declared)`,
      state: project.deployment_countries.length > 0 ? "partial" : "not-measured",
      source: deploymentSource,
      retrieved_at: project.deployment_countries.length > 0 ? deploymentRetrieved : null,
      method:
        "Deployment countries declared in the registry record. They were not independently verified and may be incomplete.",
      confidence: project.deployment_countries.length > 0 ? "low" : "unknown",
      limitations: [
        "Deployment breadth is not a measure of health, safety, security, clinical suitability or accessibility.",
        "A country listing does not show that a deployment is active or government-owned."
      ]
    }),
    signal({
      metric: "standards_alignment",
      label: "Standards alignment",
      dimension: "adoption",
      value: project.standards_alignment.length > 0 ? project.standards_alignment.length : null,
      display: `${count(project.standards_alignment.length)} standards or formats listed`,
      state: project.standards_alignment.length > 0 ? "partial" : "not-measured",
      source: projectFieldSource(project, "standards_alignment"),
      retrieved_at: project.standards_alignment.length > 0 ? standardsRetrieved : null,
      method:
        "Standards and formats listed in the project record. The Atlas did not verify conformance.",
      confidence: project.standards_alignment.length > 0 ? "low" : "unknown",
      limitations: ["A listed standard does not show that the implementation conforms to it."]
    }),
    signal({
      metric: "dpg_status",
      label: "DPG status",
      dimension: "adoption",
      value: project.project_types.includes("DPG") ? "DPG" : null,
      display: project.project_types.includes("DPG")
        ? "Registered Digital Public Good (declared by the registry)"
        : "Not a DPG in this dataset",
      state: "partial",
      source: "Digital Public Goods Registry",
      retrieved_at: projectFieldRetrievedAt(project, "description"),
      method:
        "Registry status copied from the project record. It is not an assessment of health, security, accessibility or clinical suitability.",
      confidence: "medium",
      limitations: [
        "DPG status is a registry recognition, not a guarantee of quality or fitness for a particular use."
      ]
    }),
    signal({
      metric: "ecosystem_score",
      label: "Ecosystem score",
      dimension: "adoption",
      value: ecosystemConflict ? null : project.ecosystem_score,
      display: `${project.ecosystem_score}/100 (phase-one adoption heuristic)`,
      state: "partial",
      source: "Atlas phase-one heuristic",
      retrieved_at: project.last_updated,
      method:
        "Phase-one heuristic from deployment breadth, standards alignment, registry features and ecosystem relevance. It is not part of Community Health.",
      confidence: "low",
      coverage: {
        measured: 0,
        partial: 3,
        missing: 0,
        total: 3,
        label: "0 of 3 inputs measured; 3 declared or heuristic"
      },
      limitations: [
        "Adoption reach is not a health score and does not show that the software is safe, secure, accessible or clinically suitable.",
        "The score is context for discovery, not a ranking."
      ]
    })
  ];
}

function snapshotFor(
  project: Project,
  repository: Repository | undefined,
  referenceDate: Date
): CommunityHealthAssessment["snapshot"] {
  const checkedAt = repository ? repositoryRetrievedAt(repository) : project.last_updated || null;
  if (!checkedAt || Number.isNaN(Date.parse(checkedAt))) {
    return {
      state: "unavailable",
      checked_at: null,
      age_days: null,
      stale_after_days: STALE_AFTER_DAYS
    };
  }
  const age = daysBetween(checkedAt, referenceDate);
  return {
    state: age > STALE_AFTER_DAYS ? "stale" : "fresh",
    checked_at: checkedAt,
    age_days: age,
    stale_after_days: STALE_AFTER_DAYS
  };
}

/**
 * Build the full assessment for one project. Pure: pass a fixed reference date in tests.
 */
export function buildCommunityHealthAssessment(
  project: Project,
  repository: Repository | undefined,
  options: AssessmentOptions = {}
): CommunityHealthAssessment {
  const referenceDate = options.referenceDate ?? new Date();
  const signal = (input: SignalInput) => buildSignal(input, referenceDate);

  const dimensions: CommunityHealthDimension[] = [
    dimension("activity", activitySignals(project, repository, signal)),
    dimension("responsiveness", responsivenessSignals(project, repository, signal)),
    dimension("contributor_health", contributorHealthSignals(project, repository, signal)),
    dimension("sustainability", sustainabilitySignals(project, repository, signal)),
    dimension("governance", governanceSignals(project, repository, signal)),
    dimension("documentation", documentationSignals(project, repository, signal)),
    dimension("accessibility", accessibilitySignals(project, signal)),
    dimension("adoption", adoptionSignals(project, signal), false)
  ];

  const healthDimensions = dimensions.filter((item) => item.in_community_health);
  const dimensionsWithEvidence = healthDimensions.filter((item) =>
    ["measured", "partial", "stale", "conflicting"].includes(item.state)
  ).length;
  const notAssessed = healthDimensions.filter((item) => item.state === "not-assessed").length;
  const notMeasured = healthDimensions.filter((item) => item.state === "not-measured").length;
  const allHealthSignals = healthDimensions.flatMap((item) => item.signals);
  const measuredSignals = allHealthSignals.filter((item) => item.state === "measured").length;
  const partialSignals = allHealthSignals.filter((item) =>
    ["partial", "stale", "conflicting"].includes(item.state)
  ).length;
  const missingSignals = allHealthSignals.filter((item) =>
    ["not-measured", "not-assessed", "not-applicable", "unavailable"].includes(item.state)
  ).length;
  const coverageLabel = `${dimensionsWithEvidence} of ${HEALTH_DIMENSIONS.length} Community Health dimensions have evidence${
    notAssessed > 0 ? `; ${notAssessed} not assessed` : ""
  }${notMeasured > 0 ? `; ${notMeasured} not measured` : ""}.`;

  return communityHealthAssessmentSchema.parse({
    version: COMMUNITY_HEALTH_ASSESSMENT_VERSION,
    generated_at: referenceDate.toISOString(),
    reference_date: referenceDate.toISOString().slice(0, 10),
    snapshot: snapshotFor(project, repository, referenceDate),
    coverage: {
      dimensions_with_evidence: dimensionsWithEvidence,
      dimensions_total: HEALTH_DIMENSIONS.length,
      measured_signals: measuredSignals,
      partial_signals: partialSignals,
      missing_signals: missingSignals,
      total_signals: Math.max(1, allHealthSignals.length),
      label: coverageLabel
    },
    dimensions
  });
}

/** Every repository record matching the project's listed repository URLs. */
export function findRepositories(project: Project, repositories: Repository[]): Repository[] {
  const byUrl = new Map(
    repositories.map((repository) => [normaliseRepositoryUrl(repository.url), repository])
  );
  const found: Repository[] = [];
  for (const url of project.repository_urls) {
    const repository = byUrl.get(normaliseRepositoryUrl(url));
    if (repository && !found.includes(repository)) found.push(repository);
  }
  return found;
}

/**
 * The project-level headline repository. All repositories remain available through
 * `findRepositories`; this only chooses the one whose project-level metrics are shown. Role
 * priority prevents an auxiliary tooling or documentation repository from becoming the headline.
 */
export function findRepository(
  project: Project,
  repositories: Repository[]
): Repository | undefined {
  return [...findRepositories(project, repositories)].sort(
    (left, right) =>
      repositoryRolePriority(left.role ?? "unknown") -
        repositoryRolePriority(right.role ?? "unknown") || left.url.localeCompare(right.url)
  )[0];
}

/**
 * Apply the assessment, and refresh scores that are derived from the inputs, to one project.
 * Curated maturity scores are preserved. Accessibility maturity is cleared when there is no
 * assessment, because a band would imply one.
 */
export function finalizeCommunityHealth(
  project: Project,
  repositories: Repository[],
  options: AssessmentOptions = {}
): Project {
  const repository = findRepository(project, repositories);
  let next = project;

  if (project.maturity_scores_basis !== "curated") {
    next = {
      ...next,
      maturity_scores: deriveMaturityScores({
        ...next,
        accessibility_assessment: next.accessibility_assessment
      }),
      maturity_scores_basis: "derived"
    };
  }

  if (!accessibilityWasAssessed(next) || next.accessibility_assessment?.score == null) {
    next = { ...next, accessibility_maturity: null };
  }

  const assessment = buildCommunityHealthAssessment(next, repository, options);
  return {
    ...next,
    community_health: { ...next.community_health, assessment }
  };
}

/** Apply the assessment to every project in a dataset. */
export function finalizeCommunityHealthDataset(
  projects: Project[],
  repositories: Repository[],
  options: AssessmentOptions = {}
): Project[] {
  return projects.map((project) => finalizeCommunityHealth(project, repositories, options));
}

export function dimensionOf(
  assessment: CommunityHealthAssessment,
  key: CommunityHealthDimensionKey
): CommunityHealthDimension | undefined {
  return assessment.dimensions.find((item) => item.key === key);
}

export function signalOf(
  assessment: CommunityHealthAssessment,
  dimensionKey: CommunityHealthDimensionKey,
  metric: string
): CommunityHealthSignal | undefined {
  return dimensionOf(assessment, dimensionKey)?.signals.find((item) => item.metric === metric);
}

/**
 * Columns shared by the CSV export and the HTML panel. Keeping this mapping in one place is what
 * makes JSON, CSV and HTML agree on the same snapshot.
 */
export function communityHealthCsvFields(
  assessment: CommunityHealthAssessment
): Record<string, string | number> {
  const dimensionState = (key: CommunityHealthDimensionKey) =>
    dimensionOf(assessment, key)?.state ?? "not-measured";
  const accessibility = signalOf(assessment, "accessibility", "accessibility")?.accessibility;
  const closure = signalOf(assessment, "responsiveness", "issue_closure_rate");
  const median = signalOf(assessment, "responsiveness", "median_issue_response_hours");
  const lastCommit = signalOf(assessment, "activity", "last_commit_date");
  const window = signalOf(assessment, "activity", "measurement_window");
  const sustainability = signalOf(assessment, "sustainability", "sustainability_score");
  const activity = signalOf(assessment, "activity", "activity_score");
  const concentration = signalOf(assessment, "contributor_health", "contributor_concentration");
  const scorecard = signalOf(assessment, "sustainability", "openssf_scorecard");
  const vulnerable = signalOf(assessment, "sustainability", "vulnerable_dependencies");

  return {
    community_health_version: assessment.version,
    community_health_coverage: assessment.coverage.label,
    community_health_snapshot: `${assessment.snapshot.state}${
      assessment.snapshot.checked_at ? ` (${dateOnly(assessment.snapshot.checked_at)})` : ""
    }`,
    activity_state: dimensionState("activity"),
    responsiveness_state: dimensionState("responsiveness"),
    contributor_health_state: dimensionState("contributor_health"),
    sustainability_state: dimensionState("sustainability"),
    governance_state: dimensionState("governance"),
    documentation_state: dimensionState("documentation"),
    accessibility_state: dimensionState("accessibility"),
    adoption_state: dimensionState("adoption"),
    accessibility_assessment: accessibility?.assessment_status ?? "not-assessed",
    accessibility_evidence_url: accessibility?.evidence_url ?? "",
    accessibility_display:
      signalOf(assessment, "accessibility", "accessibility")?.display ?? "Not assessed",
    activity_score_state: activity?.state ?? "not-measured",
    sustainability_score_state: sustainability?.state ?? "not-measured",
    sustainability_score_coverage: sustainability?.coverage?.label ?? "",
    top_contributor_share: concentration?.value ?? "",
    top_contributor_share_state: concentration?.state ?? "not-measured",
    openssf_scorecard: scorecard?.value ?? "",
    openssf_scorecard_state: scorecard?.state ?? "not-measured",
    vulnerable_dependency_packages: vulnerable?.sample?.numerator ?? "",
    vulnerable_dependency_advisories:
      vulnerable?.display.match(/\(([\d,]+) advisories?\)/)?.[1] ?? "",
    vulnerable_dependency_state: vulnerable?.state ?? "not-measured",
    sbom_package_count: vulnerable?.sample?.denominator ?? "",
    issue_closure_rate: closure?.value ?? "",
    issue_closure_numerator: closure?.sample?.numerator ?? "",
    issue_closure_denominator: closure?.sample?.denominator ?? "",
    issue_closure_sample_size: closure?.sample?.size ?? "",
    issue_closure_period: closure?.sample?.period_label ?? "",
    median_issue_response_state: median?.state ?? "unavailable",
    median_issue_response_display: median?.display ?? "Unavailable",
    median_issue_response_hours: median?.value ?? "",
    median_issue_response_sample_size: median?.sample?.size ?? "",
    median_issue_response_issues_sampled: median?.sample?.denominator ?? "",
    median_issue_response_no_response:
      median?.sample?.denominator != null && median.sample.size != null
        ? median.sample.denominator - median.sample.size
        : "",
    stale_open_issue_count: signalOf(assessment, "responsiveness", "open_issue_age")?.value ?? "",
    stale_open_issue_state:
      signalOf(assessment, "responsiveness", "open_issue_age")?.state ?? "not-measured",
    stale_open_issue_display:
      signalOf(assessment, "responsiveness", "open_issue_age")?.display ?? "Not measured",
    last_commit_date: lastCommit?.display ?? "",
    measurement_window: window?.display ?? ""
  };
}

/** Stable column order for the CSV and for tests that compare exports. */
export const COMMUNITY_HEALTH_CSV_COLUMNS = [
  "community_health_version",
  "community_health_coverage",
  "community_health_snapshot",
  "activity_state",
  "responsiveness_state",
  "contributor_health_state",
  "sustainability_state",
  "governance_state",
  "documentation_state",
  "accessibility_state",
  "adoption_state",
  "accessibility_assessment",
  "accessibility_evidence_url",
  "accessibility_display",
  "activity_score_state",
  "sustainability_score_state",
  "sustainability_score_coverage",
  "top_contributor_share",
  "top_contributor_share_state",
  "openssf_scorecard",
  "openssf_scorecard_state",
  "vulnerable_dependency_packages",
  "vulnerable_dependency_display",
  "vulnerable_dependency_state",
  "sbom_package_count",
  "issue_closure_rate",
  "issue_closure_numerator",
  "issue_closure_denominator",
  "issue_closure_sample_size",
  "issue_closure_period",
  "median_issue_response_state",
  "median_issue_response_display",
  "median_issue_response_hours",
  "median_issue_response_sample_size",
  "median_issue_response_issues_sampled",
  "median_issue_response_no_response",
  "stale_open_issue_count",
  "stale_open_issue_state",
  "stale_open_issue_display",
  "last_commit_date",
  "measurement_window"
] as const;

/** The method block published once in projects.json. */
export function communityHealthMethod() {
  return {
    version: COMMUNITY_HEALTH_ASSESSMENT_VERSION,
    stale_after_days: STALE_AFTER_DAYS,
    states: COMMUNITY_HEALTH_STATE_DEFINITIONS,
    dimension_labels: COMMUNITY_HEALTH_DIMENSION_LABELS,
    health_dimensions: HEALTH_DIMENSIONS,
    adoption_is_not_health: true,
    rules: [
      "A missing value is never displayed as zero.",
      "Zero is shown only when a source measured zero, such as an open advisory count of 0.",
      "Every non-null value carries a source, retrieval date and method.",
      "Every percentage carries a numerator, denominator, sample size and sample period.",
      "Every median or average carries a sample size and bot-filtering note.",
      "A stale snapshot keeps its actual date and is labelled stale.",
      "Conflicting sources are shown as conflicting and are not averaged.",
      "A composite score shows its coverage and never counts a missing dimension as a failure.",
      "Deployment breadth, standards and DPG status are adoption context, never a health score."
    ]
  };
}
