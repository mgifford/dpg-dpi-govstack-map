import { describe, it, expect } from "vitest";
import {
  projectSchema,
  repositorySchema,
  communityHealthSignalSchema,
  type Project,
  type Repository
} from "../src/lib/schema";
import {
  buildCommunityHealthAssessment,
  communityHealthCsvFields,
  dimensionOf,
  finalizeCommunityHealth,
  signalOf
} from "../src/lib/community-health";

const projectInput = {
  id: "fixture",
  name: "Fixture",
  description: "A fixture for Community Health tests.",
  category: "DPG",
  project_type: "DPG",
  tags: [],
  website: "https://example.org",
  project_page: "",
  repository_urls: ["https://github.com/example/repo"],
  documentation_urls: ["https://docs.example.org"],
  licenses: ["MIT"],
  governance_model: "foundation",
  funding_model: "grant",
  standards_alignment: ["FHIR"],
  interoperability_frameworks: [],
  deployment_countries: ["Kenya"],
  steward_organizations: ["example-org"],
  maintainers: ["Example team"],
  related_projects: [],
  sdgs: [],
  dpi_domains: [],
  maturity_level: "mature",
  sustainability_score: 59,
  activity_score: 96,
  ecosystem_score: 100,
  accessibility_score: 0,
  community_health: {
    commits_last_12_months: 7315,
    contributors_last_12_months: 24,
    issue_closure_rate: 0.85,
    median_issue_response_hours: 0,
    releases_last_12_months: 18,
    contributor_diversity_index: 0.55,
    governance_maturity: 70,
    documentation_quality: 72,
    onboarding_quality: 68,
    dependency_freshness: 65,
    security_advisories_open: null,
    openssf_scorecard: null
  },
  provenance: {
    issue_closure_rate: [
      {
        source: "GitHub GraphQL API",
        retrieved_at: "2026-12-07T09:07:03.230Z",
        confidence: 0.95,
        kind: "scraped" as const,
        note: "Closed issues as a share of all issues."
      }
    ]
  },
  last_updated: "2026-12-07T09:07:03.230Z"
};

const repositoryInput = {
  platform: "github" as const,
  url: "https://github.com/example/repo",
  license: "MIT",
  stars: 1034,
  forks: 574,
  watchers: 1034,
  contributors: 91,
  open_issues: 408,
  closed_issues: 2322,
  releases: 18,
  latest_release: "v3.0.2",
  latest_commit: "2026-12-07T08:09:09Z",
  commit_frequency: 140.67,
  release_frequency: 1.5,
  bus_factor: 3,
  governance_files: ["CODE_OF_CONDUCT.md", "CONTRIBUTING.md", "SECURITY.md"],
  code_of_conduct: true,
  contributing_guidelines: true,
  security_policy: true,
  accessibility_file: false,
  docs_folder: false,
  archived: false,
  release_downloads: 15454,
  release_assets: 15,
  dependency_health: 65,
  openssf_score: null,
  provenance: {
    url: [
      {
        source: "GitHub API",
        retrieved_at: "2026-12-07T09:07:03.230Z",
        confidence: 0.99,
        kind: "scraped" as const,
        note: "Repository snapshot."
      }
    ]
  }
};

function project(overrides: Record<string, unknown> = {}): Project {
  return projectSchema.parse({ ...projectInput, ...overrides });
}

function repository(overrides: Record<string, unknown> = {}): Repository {
  return repositorySchema.parse({ ...repositoryInput, ...overrides });
}

describe("Community Health provenance", () => {
  it("shows accessibility as not assessed, not as a failure score", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const accessibility = signalOf(assessment, "accessibility", "accessibility")!;

    expect(accessibility.value).toBeNull();
    expect(accessibility.state).toBe("not-assessed");
    expect(accessibility.display).toBe("Not assessed");
    expect(accessibility.display).not.toContain("0");
    expect(accessibility.accessibility?.assessment_status).toBe("not-assessed");
    expect(dimensionOf(assessment, "accessibility")?.state).toBe("not-assessed");
  });

  it("uses the assessment score instead of the legacy accessibility_score", () => {
    const assessed = project({
      accessibility_assessment: {
        assessment_status: "third-party-audited",
        wcag_target: "WCAG 2.2 AA",
        scope: "Public web application",
        assistive_technologies: ["NVDA"],
        evidence_url: "https://example.org/audit",
        assessment_date: "2026-11-30",
        known_barriers: [],
        score: 78
      }
    });
    const assessment = buildCommunityHealthAssessment(assessed, repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const accessibility = signalOf(assessment, "accessibility", "accessibility")!;

    expect(accessibility.value).toBe(78);
    expect(accessibility.state).toBe("measured");
    expect(accessibility.display).toBe("78/100 from a third-party-audited assessment");
    expect(accessibility.accessibility?.score).toBe(78);

    const finalized = finalizeCommunityHealth(assessed, [repository()], {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    expect(finalized.maturity_scores.accessibility.score).toBe(78);
  });

  it("does not turn the legacy placeholder into a score when an assessment has no number", () => {
    const assessed = project({
      accessibility_assessment: {
        assessment_status: "third-party-audited",
        wcag_target: "WCAG 2.2 AA",
        scope: "Public web application",
        assistive_technologies: ["NVDA"],
        evidence_url: "https://example.org/audit",
        assessment_date: "2026-11-30",
        known_barriers: []
      }
    });
    const assessment = buildCommunityHealthAssessment(assessed, repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const accessibility = signalOf(assessment, "accessibility", "accessibility")!;

    expect(accessibility.value).toBeNull();
    expect(accessibility.state).toBe("partial");
    expect(accessibility.display).not.toContain("0/100");
    expect(accessibility.display).toContain("no numeric score");

    const finalized = finalizeCommunityHealth(assessed, [repository()], {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    expect(finalized.maturity_scores.accessibility.score).toBeNull();
    expect(finalized.accessibility_maturity).toBeNull();
  });

  it("never serializes a missing or unassessed signal as zero", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const serialized = JSON.parse(JSON.stringify(assessment));
    const missing = serialized.dimensions
      .flatMap((dimension: { signals: { state: string; value: unknown }[] }) => dimension.signals)
      .filter((signal: { state: string; value: unknown }) =>
        ["not-measured", "not-assessed", "not-applicable", "unavailable"].includes(signal.state)
      );

    expect(missing.length).toBeGreaterThan(0);
    for (const signal of missing) {
      expect(signal.value).toBeNull();
    }
  });

  it("requires a numerator, denominator, sample size and period for issue closure", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const closure = signalOf(assessment, "responsiveness", "issue_closure_rate")!;

    expect(closure.value).toBe(0.85);
    expect(closure.sample?.numerator).toBe(2322);
    expect(closure.sample?.denominator).toBe(2730);
    expect(closure.sample?.size).toBe(2730);
    expect(closure.sample?.period_label).toContain("All issues");
    expect(closure.display).toContain("2,322 of 2,730");
  });

  it("shows a zero-hour legacy response value as unavailable, not as instant response", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const median = signalOf(assessment, "responsiveness", "median_issue_response_hours")!;

    expect(median.value).toBeNull();
    expect(median.state).toBe("unavailable");
    expect(median.display).toContain("placeholder");
    expect(median.sample_size).toBeNull();
  });

  it("rejects a numeric value in a not-measured state", () => {
    expect(() =>
      communityHealthSignalSchema.parse({
        metric: "accessibility",
        label: "Accessibility assessment",
        dimension: "accessibility",
        value: 0,
        display: "0/100",
        state: "not-assessed",
        source: "Atlas manual curation",
        retrieved_at: null,
        method: "No audit was found.",
        confidence: "unknown",
        accessibility: {
          assessment_status: "not-assessed",
          wcag_target: null,
          scope: null,
          assistive_technologies: [],
          evidence_url: null,
          assessment_date: null,
          known_barriers: []
        }
      })
    ).toThrow();
  });

  it("labels conflicting sustainability values instead of averaging them", () => {
    // Curated scores are kept by the schema, so this fixture can represent two fields that
    // disagree. The assessment must not silently choose one.
    const conflicting = project({
      maturity_scores_basis: "curated",
      maturity_scores: {
        code: { score: 96, rationale: "Curated." },
        governance: { score: 70, rationale: "Curated." },
        stewardship: { score: 59, rationale: "Curated." },
        public_sector: { score: 100, rationale: "Curated." },
        accessibility: { score: null, rationale: "Not assessed." },
        sustainability: { score: 100, rationale: "Curated." },
        security: { score: null, rationale: "Not measured." },
        interoperability: { score: 100, rationale: "Curated." },
        procurement: { score: 100, rationale: "Curated." },
        community: { score: 85, rationale: "Curated." },
        documentation: { score: 72, rationale: "Curated." }
      }
    });
    const assessment = buildCommunityHealthAssessment(conflicting, repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const sustainability = signalOf(assessment, "sustainability", "sustainability_score")!;

    expect(sustainability.state).toBe("conflicting");
    expect(sustainability.value).toBeNull();
    expect(sustainability.conflicts.length).toBeGreaterThanOrEqual(2);
    expect(sustainability.display).toContain("Conflicting values");
  });

  it("rejects a conflicting signal that hides the conflict behind one value", () => {
    expect(() =>
      communityHealthSignalSchema.parse({
        metric: "sustainability_score",
        label: "Sustainability score",
        dimension: "sustainability",
        value: 59,
        display: "59/100",
        state: "conflicting",
        source: "Atlas scoring formula",
        retrieved_at: "2026-12-07T00:00:00Z",
        method: "A method.",
        confidence: "unknown",
        conflicts: []
      })
    ).toThrow();
  });

  it("gives every displayed value a source, retrieval date and method", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });

    for (const dimension of assessment.dimensions) {
      for (const signal of dimension.signals) {
        if (signal.value === null) continue;
        expect(signal.source.trim().length).toBeGreaterThan(0);
        expect(signal.retrieved_at).toBeTruthy();
        expect(Number.isNaN(Date.parse(signal.retrieved_at!))).toBe(false);
        expect(signal.method.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it("requires coverage on every composite score", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const composites = assessment.dimensions
      .flatMap((dimension) => dimension.signals)
      .filter((signal) =>
        [
          "activity_score",
          "sustainability_score",
          "ecosystem_score",
          "governance_maturity",
          "documentation_quality"
        ].includes(signal.metric)
      );

    expect(composites.length).toBeGreaterThan(0);
    for (const signal of composites) {
      expect(signal.coverage).not.toBeNull();
      expect(signal.coverage!.total).toBeGreaterThan(0);
    }
  });

  it("keeps adoption context out of Community Health coverage", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const adoption = dimensionOf(assessment, "adoption")!;
    const healthMetrics = assessment.dimensions
      .filter((dimension) => dimension.in_community_health)
      .flatMap((dimension) => dimension.signals.map((signal) => signal.metric));

    expect(adoption.in_community_health).toBe(false);
    expect(healthMetrics).not.toContain("deployment_countries");
    expect(healthMetrics).not.toContain("standards_alignment");
    expect(healthMetrics).not.toContain("ecosystem_score");
  });

  it("labels a stale snapshot with its actual date", () => {
    const staleRepository = repository({
      provenance: {
        url: [
          {
            source: "GitHub API",
            retrieved_at: "2026-01-01T00:00:00Z",
            confidence: 0.99,
            kind: "scraped",
            note: "Old snapshot."
          }
        ]
      }
    });
    const assessment = buildCommunityHealthAssessment(project(), staleRepository, {
      referenceDate: new Date("2026-03-01T12:00:00Z")
    });
    const commits = signalOf(assessment, "activity", "commits_last_12_months")!;

    expect(assessment.snapshot.state).toBe("stale");
    expect(assessment.snapshot.checked_at).toBe("2026-01-01T00:00:00Z");
    expect(commits.state).toBe("stale");
    expect(commits.display).toContain("2026-01-01");
  });

  it("reports top-contributor concentration with its sample and bot policy", () => {
    const assessed = buildCommunityHealthAssessment(
      project(),
      repository({
        top_contributor_share: 0.75,
        top_contributor_commits: 3,
        contributor_commit_total: 4,
        contributor_sample_size: 2,
        bots_excluded: 1
      }),
      { referenceDate: new Date("2026-12-07T12:00:00Z") }
    );
    const concentration = signalOf(assessed, "contributor_health", "contributor_concentration")!;

    expect(concentration.value).toBe(0.75);
    expect(concentration.state).toBe("partial");
    expect(concentration.display).toContain("75%");
    expect(concentration.display).toContain("1 bot account");
    expect(concentration.sample?.numerator).toBe(3);
    expect(concentration.sample?.denominator).toBe(4);
    expect(concentration.sample?.size).toBe(2);
    expect(concentration.sample?.bot_filtering).toContain("[bot]");
    expect(communityHealthCsvFields(assessed).top_contributor_share).toBe(0.75);
    expect(communityHealthCsvFields(assessed).top_contributor_share_state).toBe("partial");
  });

  it("reports SBOM packages with OSV advisories without calling it freshness", () => {
    const assessed = buildCommunityHealthAssessment(
      project(),
      repository({
        sbom_package_count: 1567,
        vulnerable_dependency_packages: 33,
        vulnerable_dependency_advisories: 76,
        dependency_scan_checked_at: "2026-12-07T13:58:16.244Z"
      }),
      { referenceDate: new Date("2026-12-07T14:00:00Z") }
    );
    const vulnerable = signalOf(assessed, "sustainability", "vulnerable_dependencies")!;

    expect(vulnerable.value).toBe(33);
    expect(vulnerable.state).toBe("measured");
    expect(vulnerable.sample?.denominator).toBe(1567);
    expect(vulnerable.display).toContain("76 advisories");
    expect(vulnerable.limitations.join(" ")).toContain("not a dependency-freshness score");
    expect(communityHealthCsvFields(assessed).vulnerable_dependency_packages).toBe(33);
    expect(communityHealthCsvFields(assessed).sbom_package_count).toBe(1567);
  });

  it("reports a public OpenSSF Scorecard result when one was collected", () => {
    const assessed = buildCommunityHealthAssessment(
      project({
        community_health: {
          ...projectInput.community_health,
          openssf_scorecard: 7.5
        },
        provenance: {
          ...projectInput.provenance,
          openssf_scorecard: [
            {
              source: "OpenSSF Scorecard API",
              retrieved_at: "2026-11-30T00:00:00Z",
              confidence: 0.9,
              kind: "scraped" as const,
              note: "Scorecard v5.7.0 published 2026-11-30."
            }
          ]
        }
      }),
      repository(),
      { referenceDate: new Date("2026-12-07T12:00:00Z") }
    );
    const scorecard = signalOf(assessed, "sustainability", "openssf_scorecard")!;

    expect(scorecard.value).toBe(7.5);
    expect(scorecard.state).toBe("measured");
    expect(scorecard.source).toBe("OpenSSF Scorecard API");
    expect(scorecard.retrieved_at).toBe("2026-11-30T00:00:00Z");
    expect(communityHealthCsvFields(assessed).openssf_scorecard).toBe(7.5);
    expect(communityHealthCsvFields(assessed).openssf_scorecard_state).toBe("measured");
  });

  it("reports stale open issues and sampled first response with their windows", () => {
    const assessed = buildCommunityHealthAssessment(
      project(),
      repository({
        stale_open_issue_count: 174,
        stale_issue_cutoff: "2026-06-10",
        issue_response_median_hours: 12.5,
        issue_response_sample_size: 31,
        issue_response_issues_sampled: 50,
        issue_response_no_response: 19,
        issue_response_bots_excluded: 2,
        issue_response_period_start: "2025-12-07",
        issue_response_period_end: "2026-12-07"
      }),
      { referenceDate: new Date("2026-12-07T12:00:00Z") }
    );
    const median = signalOf(assessed, "responsiveness", "median_issue_response_hours")!;
    const stale = signalOf(assessed, "responsiveness", "open_issue_age")!;
    const bots = signalOf(assessed, "responsiveness", "bot_filtering")!;

    expect(median.value).toBe(12.5);
    expect(median.state).toBe("partial");
    expect(median.sample?.size).toBe(31);
    expect(median.sample?.denominator).toBe(50);
    expect(median.display).toContain("19 had none");
    expect(median.sample?.bot_filtering).toContain("[bot]");

    expect(stale.value).toBe(174);
    expect(stale.state).toBe("partial");
    expect(stale.display).toContain("2026-06-10");
    expect(stale.sample?.denominator).toBe(408);

    expect(bots.state).toBe("partial");
    expect(bots.display).toContain("not filtered");
  });

  it("keeps CSV and JSON on the same snapshot", () => {
    const assessment = buildCommunityHealthAssessment(project(), repository(), {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });
    const csv = communityHealthCsvFields(assessment);
    const closure = signalOf(assessment, "responsiveness", "issue_closure_rate")!;
    const accessibility = signalOf(assessment, "accessibility", "accessibility")!;
    const activityScore = signalOf(assessment, "activity", "activity_score")!;

    expect(csv.community_health_version).toBe(assessment.version);
    expect(csv.activity_score_state).toBe(activityScore.state);
    expect(csv.community_health_coverage).toBe(assessment.coverage.label);
    expect(csv.issue_closure_numerator).toBe(closure.sample?.numerator);
    expect(csv.issue_closure_denominator).toBe(closure.sample?.denominator);
    expect(csv.issue_closure_sample_size).toBe(closure.sample?.size);
    expect(csv.accessibility_assessment).toBe("not-assessed");
    expect(csv.accessibility_display).toBe(accessibility.display);
    expect(csv.accessibility_state).toBe("not-assessed");
  });

  it("refreshes derived maturity scores so sustainability and community do not contradict", () => {
    const finalized = finalizeCommunityHealth(project(), [repository()], {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });

    expect(finalized.maturity_scores_basis).toBe("derived");
    expect(finalized.maturity_scores.sustainability.score).toBe(finalized.sustainability_score);
    expect(finalized.maturity_scores.community.score).toBe(
      Math.round(finalized.community_health.issue_closure_rate! * 100)
    );
    expect(finalized.maturity_scores.accessibility.score).toBeNull();
    expect(finalized.accessibility_maturity).toBeNull();
  });

  it("does not overwrite curated maturity scores", () => {
    const curated = project({
      maturity_scores_basis: "curated",
      maturity_scores: {
        code: { score: 96, rationale: "Curated code." },
        governance: { score: 70, rationale: "Curated governance." },
        stewardship: { score: 59, rationale: "Curated stewardship." },
        public_sector: { score: 100, rationale: "Curated public sector." },
        accessibility: { score: null, rationale: "Not assessed." },
        sustainability: { score: 59, rationale: "Curated sustainability." },
        security: { score: null, rationale: "Not measured." },
        interoperability: { score: 100, rationale: "Curated interoperability." },
        procurement: { score: 100, rationale: "Curated procurement." },
        community: { score: 85, rationale: "Curated community." },
        documentation: { score: 72, rationale: "Curated documentation." }
      }
    });

    const finalized = finalizeCommunityHealth(curated, [repository()], {
      referenceDate: new Date("2026-12-07T12:00:00Z")
    });

    expect(finalized.maturity_scores_basis).toBe("curated");
    expect(finalized.maturity_scores.code.rationale).toBe("Curated code.");
  });
});
