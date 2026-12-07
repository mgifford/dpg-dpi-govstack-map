/**
 * Reproduce the Community Health evidence-gap counts from the current Atlas snapshot.
 *
 * Usage:
 *   npm run audit:health-gaps
 *
 * It does not fetch anything and does not modify data. Use the output to see which signals are
 * genuinely measured and which are still not-measured, unavailable or heuristic.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { atlasDatasetSchema, type Project, type Repository } from "../../src/lib/schema.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");

function repoFor(project: Project, repositories: Repository[]): Repository | undefined {
  const normalise = (url: string) =>
    url
      .replace(/\.git$/, "")
      .replace(/\/+$/, "")
      .toLowerCase();
  for (const url of project.repository_urls) {
    const found = repositories.find((repository) => normalise(repository.url) === normalise(url));
    if (found) return found;
  }
  return undefined;
}

function signalValue(
  project: Project,
  dimension: string,
  metric: string
): { state: string; value: unknown } | undefined {
  const group = project.community_health.assessment?.dimensions.find(
    (item) => item.key === dimension
  );
  const signal = group?.signals.find((item) => item.metric === metric);
  return signal ? { state: signal.state, value: signal.value } : undefined;
}

function main(): void {
  const dataset = atlasDatasetSchema.parse(JSON.parse(readFileSync(ATLAS_PATH, "utf8")));

  const withRepository: Project[] = [];
  const withoutRepository: Project[] = [];
  const issueCountsRead: Project[] = [];
  const legacyMedianNonZero: Project[] = [];
  const accessibilityAssessed: Project[] = [];
  const securityMeasured: Project[] = [];
  const openssfMeasured: Project[] = [];
  const topShareComputed: Project[] = [];
  const staleIssuesComputed: Project[] = [];
  const firstResponseComputed: Project[] = [];
  const botFilteringRecorded: Project[] = [];
  const contributorBotPolicyRecorded: Project[] = [];
  const dependencyScanned: Repository[] = [];
  const vulnerableRepositories: Repository[] = [];

  for (const project of dataset.projects) {
    const repository = repoFor(project, dataset.repositories);
    if (repository) withRepository.push(project);
    else withoutRepository.push(project);

    if ((project.provenance?.issue_closure_rate?.length ?? 0) > 0) issueCountsRead.push(project);
    if (project.community_health.median_issue_response_hours > 0) legacyMedianNonZero.push(project);

    const accessibility = project.community_health.assessment?.dimensions
      .find((dimension) => dimension.key === "accessibility")
      ?.signals.find((signal) => signal.metric === "accessibility");
    if (accessibility?.accessibility?.assessment_status !== "not-assessed") {
      accessibilityAssessed.push(project);
    }

    if (signalValue(project, "sustainability", "security_advisories_open")?.state === "measured") {
      securityMeasured.push(project);
    }
    if (signalValue(project, "sustainability", "openssf_scorecard")?.state === "measured") {
      openssfMeasured.push(project);
    }
    const concentration = signalValue(project, "contributor_health", "contributor_concentration");
    if (concentration?.value != null) topShareComputed.push(project);
    if (repository?.bots_excluded != null) contributorBotPolicyRecorded.push(project);
    if (signalValue(project, "responsiveness", "open_issue_age")?.value != null) {
      staleIssuesComputed.push(project);
    }
    if (signalValue(project, "responsiveness", "median_issue_response_hours")?.value != null) {
      firstResponseComputed.push(project);
    }
    if (repository?.sbom_package_count != null) dependencyScanned.push(repository);
    if (repository && (repository.vulnerable_dependency_packages ?? 0) > 0) {
      vulnerableRepositories.push(repository);
    }
    if (signalValue(project, "responsiveness", "bot_filtering")?.state !== "not-measured") {
      botFilteringRecorded.push(project);
    }
  }

  const result = {
    snapshot: {
      generated_at: dataset.generated_at,
      projects: dataset.projects.length,
      repositories: dataset.repositories.length
    },
    repositoryCoverage: {
      with_repository_record: withRepository.length,
      github: withRepository.filter(
        (project) => repoFor(project, dataset.repositories)?.platform === "github"
      ).length,
      gitlab: withRepository.filter(
        (project) => repoFor(project, dataset.repositories)?.platform === "gitlab"
      ).length,
      without_repository_record: withoutRepository.length
    },
    measuredSignals: {
      issue_counts_read: issueCountsRead.length,
      accessibility_assessed: accessibilityAssessed.length,
      security_advisories_measured: securityMeasured.length,
      openssf_scorecard_measured: openssfMeasured.length,
      top_contributor_share_computed: topShareComputed.length,
      stale_open_issue_count_computed: staleIssuesComputed.length,
      first_response_median_computed: firstResponseComputed.length,
      issue_bot_filtering_recorded: botFilteringRecorded.length,
      contributor_bot_policy_recorded: contributorBotPolicyRecorded.length,
      dependency_sbom_scans: dependencyScanned.length,
      repositories_with_vulnerable_packages: vulnerableRepositories.length
    },
    legacyOrHeuristic: {
      legacy_median_response_nonzero_without_sample: legacyMedianNonZero.length,
      legacy_median_response_zero_placeholder: dataset.projects.length - legacyMedianNonZero.length,
      dependency_freshness_heuristic: dataset.projects.length,
      accessibility_not_assessed: dataset.projects.length - accessibilityAssessed.length
    },
    examples: {
      no_repository: withoutRepository.slice(0, 5).map((project) => project.id),
      issue_counts_read: issueCountsRead.slice(0, 5).map((project) => project.id),
      legacy_median_nonzero: legacyMedianNonZero.slice(0, 5).map((project) => project.id)
    }
  };

  console.log(JSON.stringify(result, null, 2));
}

main();
