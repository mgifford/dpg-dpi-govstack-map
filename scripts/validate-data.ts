/**
 * Validate processed Atlas dataset against Zod schemas.
 * Exits with code 1 if validation fails (used in CI and pre-build).
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../src/lib/schema.js";
import { isCanonicalCountryName, resolveCountry } from "../src/lib/countries.js";
import { withCanonicalOrganizationCountries } from "./lib/normalize.js";

const DATASET_PATH = path.resolve("data/processed/atlas.json");

async function main(): Promise<void> {
  let raw: string;
  try {
    raw = await readFile(DATASET_PATH, "utf8");
  } catch {
    console.error(`[validate-data] Cannot read ${DATASET_PATH}`);
    process.exit(1);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.error("[validate-data] Invalid JSON:", (err as Error).message);
    process.exit(1);
  }

  const result = atlasDatasetSchema.safeParse(parsed);

  if (!result.success) {
    console.error("[validate-data] Schema validation failed:");
    for (const issue of result.error.issues) {
      console.error(`  ${issue.path.join(".")} — ${issue.message}`);
    }
    process.exit(1);
  }

  const dataset = result.data;
  console.log(`[validate-data] ✓ Atlas dataset valid`);
  console.log(`  Projects:      ${dataset.projects.length}`);
  console.log(`  Organizations: ${dataset.organizations.length}`);
  console.log(`  Deployments:   ${dataset.deployments.length}`);
  console.log(`  Relationships: ${dataset.relationships.length}`);
  console.log(`  Generated at:  ${dataset.generated_at}`);

  // Additional semantic checks
  const errors: string[] = [];
  const projectIds = new Set(dataset.projects.map((p) => p.id));
  const orgIds = new Set(dataset.organizations.map((o) => o.id));
  const personIds = new Set(dataset.people.map((p) => p.id));
  const standardIds = new Set(dataset.standards.map((s) => s.id));

  for (const rel of dataset.relationships) {
    const sourceInProjects = projectIds.has(rel.source);
    const sourceInOrgs = orgIds.has(rel.source);
    const sourceInPeople = personIds.has(rel.source);
    const sourceInStandards = standardIds.has(rel.source);
    const targetInProjects = projectIds.has(rel.target);
    const targetInOrgs = orgIds.has(rel.target);
    const targetInPeople = personIds.has(rel.target);
    const targetInStandards = standardIds.has(rel.target);

    if (!sourceInProjects && !sourceInOrgs && !sourceInPeople && !sourceInStandards) {
      errors.push(
        `Relationship source "${rel.source}" not found in projects, organizations, people, or standards`
      );
    }
    if (!targetInProjects && !targetInOrgs && !targetInPeople && !targetInStandards) {
      errors.push(
        `Relationship target "${rel.target}" not found in projects, organizations, people, or standards`
      );
    }
    if (rel.source_kind === "project" && !sourceInProjects) {
      errors.push(`Relationship source "${rel.source}" is typed as project but is not a project`);
    }
    if (rel.source_kind === "organization" && !sourceInOrgs) {
      errors.push(
        `Relationship source "${rel.source}" is typed as organization but is not an organization`
      );
    }
    if (rel.source_kind === "standard" && !sourceInStandards) {
      errors.push(`Relationship source "${rel.source}" is typed as standard but is not a standard`);
    }
    if (rel.target_kind === "project" && !targetInProjects) {
      errors.push(`Relationship target "${rel.target}" is typed as project but is not a project`);
    }
    if (rel.target_kind === "organization" && !targetInOrgs) {
      errors.push(
        `Relationship target "${rel.target}" is typed as organization but is not an organization`
      );
    }
    if (rel.target_kind === "standard" && !targetInStandards) {
      errors.push(`Relationship target "${rel.target}" is typed as standard but is not a standard`);
    }
  }

  for (const dep of dataset.deployments) {
    if (!projectIds.has(dep.project)) {
      errors.push(`Deployment references unknown project "${dep.project}"`);
    }
    // Deployment records are curated (data/manual/deployments.yml), so a country that is not the
    // canonical name is an error to fix there, unlike imported labels.
    if (!isCanonicalCountryName(dep.country)) {
      const canonical = resolveCountry(dep.country);
      errors.push(
        canonical
          ? `Deployment of "${dep.project}" names "${dep.country}"; use the canonical name "${canonical.name}" in data/manual/deployments.yml`
          : `Deployment of "${dep.project}" names "${dep.country}", which is not a recognised country; see src/lib/countries.ts`
      );
    }
  }

  for (const project of dataset.projects) {
    for (const relatedProjectId of project.related_projects) {
      if (!projectIds.has(relatedProjectId)) {
        errors.push(
          `Project "${project.id}" references unknown related project "${relatedProjectId}"`
        );
      }
    }

    for (const stewardOrgId of project.steward_organizations) {
      if (!orgIds.has(stewardOrgId)) {
        errors.push(
          `Project "${project.id}" references unknown steward organization "${stewardOrgId}"`
        );
      }
    }
  }

  // Community Health provenance and quality invariants. These are the rules the page and exports
  // rely on; a missing assessment is a data error, not a rendering choice.
  for (const project of dataset.projects) {
    const assessment = project.community_health.assessment;
    if (!assessment) {
      errors.push(`Project "${project.id}" has no Community Health assessment`);
      continue;
    }

    const healthDimensions = assessment.dimensions.filter(
      (dimension) => dimension.in_community_health
    );
    const adoption = assessment.dimensions.find((dimension) => dimension.key === "adoption");
    if (!adoption) {
      errors.push(`Project "${project.id}" has no adoption context dimension`);
    } else if (adoption.in_community_health) {
      errors.push(`Project "${project.id}" counts adoption as a Community Health dimension`);
    }
    if (assessment.coverage.dimensions_total !== healthDimensions.length) {
      errors.push(
        `Project "${project.id}" coverage counts ${assessment.coverage.dimensions_total} dimensions but has ${healthDimensions.length} health dimensions`
      );
    }
    if (assessment.coverage.dimensions_with_evidence > assessment.coverage.dimensions_total) {
      errors.push(`Project "${project.id}" has more dimensions with evidence than dimensions`);
    }

    const allSignals = healthDimensions.flatMap((dimension) => dimension.signals);
    if (assessment.coverage.total_signals !== allSignals.length) {
      errors.push(
        `Project "${project.id}" coverage counts ${assessment.coverage.total_signals} signals but has ${allSignals.length}`
      );
    }

    for (const dimension of assessment.dimensions) {
      for (const signal of dimension.signals) {
        if (signal.value !== null && signal.value !== "") {
          if (!signal.source.trim() || !signal.retrieved_at || !signal.method.trim()) {
            errors.push(
              `Project "${project.id}" signal "${signal.metric}" has a value without source, retrieval date or method`
            );
          }
        }
        if (signal.metric === "issue_closure_rate" && signal.value != null) {
          const sample = signal.sample;
          if (
            !sample ||
            sample.numerator == null ||
            sample.denominator == null ||
            sample.size == null ||
            !sample.period_label.trim()
          ) {
            errors.push(
              `Project "${project.id}" issue closure rate has no numerator, denominator, sample size or period`
            );
          }
        }
        if (signal.metric === "median_issue_response_hours" && signal.value != null) {
          if (signal.sample_size == null || !signal.sample?.bot_filtering.trim()) {
            errors.push(
              `Project "${project.id}" median response time has no sample size or bot filter`
            );
          }
        }
        if (signal.state === "conflicting" && signal.conflicts.length === 0) {
          errors.push(
            `Project "${project.id}" signal "${signal.metric}" is conflicting with no explanation`
          );
        }
        if (signal.metric === "accessibility") {
          if (signal.state === "not-assessed" && signal.value != null) {
            errors.push(
              `Project "${project.id}" shows an accessibility score without an assessment`
            );
          }
          if (!signal.accessibility) {
            errors.push(`Project "${project.id}" has no accessibility assessment record`);
          } else if (
            signal.accessibility.assessment_status === "not-assessed" &&
            project.accessibility_maturity != null
          ) {
            errors.push(
              `Project "${project.id}" has an accessibility maturity band but no assessment`
            );
          }
        }
      }
    }

    if (project.maturity_scores_basis === "derived") {
      const sustainabilityMaturity = project.maturity_scores.sustainability.score;
      if (
        sustainabilityMaturity != null &&
        sustainabilityMaturity !== project.sustainability_score
      ) {
        const signal = healthDimensions
          .flatMap((dimension) => dimension.signals)
          .find((item) => item.metric === "sustainability_score");
        if (signal?.state !== "conflicting") {
          errors.push(
            `Project "${project.id}" sustainability_score ${project.sustainability_score} contradicts derived maturity ${sustainabilityMaturity} without a conflicting label`
          );
        }
      }
      if (
        (project.community_health.issue_closure_rate ?? 0) > 0 &&
        project.maturity_scores.community.score === 0
      ) {
        errors.push(
          `Project "${project.id}" community maturity is 0 even though issue data exists`
        );
      }
    }
  }

  for (const repository of dataset.repositories) {
    if (repository.top_contributor_share == null) continue;
    if (
      repository.contributor_commit_total == null ||
      repository.contributor_sample_size == null ||
      repository.bots_excluded == null ||
      repository.top_contributor_commits == null
    ) {
      errors.push(
        `Repository "${repository.url}" has a top-contributor share without its commits, sample size or bot count`
      );
      continue;
    }
    if (repository.contributor_commit_total <= 0 || repository.contributor_sample_size <= 0) {
      errors.push(
        `Repository "${repository.url}" has a top-contributor share with an empty commit or author sample`
      );
    }
    if (repository.top_contributor_commits > repository.contributor_commit_total) {
      errors.push(
        `Repository "${repository.url}" top contributor has more commits than the non-bot total`
      );
    }
    const expected = repository.top_contributor_commits / repository.contributor_commit_total;
    if (Math.abs(expected - repository.top_contributor_share) > 0.001) {
      errors.push(
        `Repository "${repository.url}" top-contributor share ${repository.top_contributor_share} does not match ${repository.top_contributor_commits}/${repository.contributor_commit_total}`
      );
    }
  }

  for (const repository of dataset.repositories) {
    if (repository.stale_open_issue_count != null) {
      if (
        !repository.stale_issue_cutoff ||
        Number.isNaN(Date.parse(repository.stale_issue_cutoff))
      ) {
        errors.push(
          `Repository "${repository.url}" has a stale-issue count without a valid cutoff`
        );
      }
      if (repository.stale_open_issue_count > repository.open_issues) {
        errors.push(
          `Repository "${repository.url}" stale-issue count ${repository.stale_open_issue_count} exceeds its open issues ${repository.open_issues}`
        );
      }
    }

    if (repository.issue_response_median_hours != null) {
      if (
        repository.issue_response_sample_size == null ||
        repository.issue_response_sample_size <= 0 ||
        repository.issue_response_issues_sampled == null ||
        repository.issue_response_no_response == null ||
        !repository.issue_response_period_start ||
        !repository.issue_response_period_end
      ) {
        errors.push(
          `Repository "${repository.url}" has a first-response median without a sample, window or no-response count`
        );
      } else if (
        repository.issue_response_sample_size + repository.issue_response_no_response !==
        repository.issue_response_issues_sampled
      ) {
        errors.push(
          `Repository "${repository.url}" first-response sample does not add up to the issues sampled`
        );
      }
    }

    if (
      repository.issue_response_issues_sampled != null &&
      repository.issue_response_sample_size != null &&
      repository.issue_response_no_response != null &&
      repository.issue_response_sample_size + repository.issue_response_no_response !==
        repository.issue_response_issues_sampled
    ) {
      errors.push(
        `Repository "${repository.url}" first-response sample has inconsistent response and no-response counts`
      );
    }

    if (repository.sbom_package_count != null) {
      if (
        repository.vulnerable_dependency_packages == null ||
        repository.vulnerable_dependency_advisories == null ||
        !repository.dependency_scan_checked_at
      ) {
        errors.push(
          `Repository "${repository.url}" has an SBOM count without a completed OSV scan`
        );
      } else if (repository.vulnerable_dependency_packages > repository.sbom_package_count) {
        errors.push(
          `Repository "${repository.url}" has more vulnerable packages than SBOM packages`
        );
      } else if (
        repository.vulnerable_dependency_packages > 0 &&
        repository.vulnerable_dependency_advisories === 0
      ) {
        errors.push(`Repository "${repository.url}" has vulnerable packages but no advisory ids`);
      }
    }
  }

  for (const organization of dataset.organizations) {
    for (const associatedProjectId of organization.associated_projects) {
      if (!projectIds.has(associatedProjectId)) {
        errors.push(
          `Organization "${organization.id}" references unknown associated project "${associatedProjectId}"`
        );
      }
    }

    for (const partnerOrgId of organization.partnerships) {
      if (!orgIds.has(partnerOrgId)) {
        errors.push(
          `Organization "${organization.id}" references unknown partner organization "${partnerOrgId}"`
        );
      }
    }
  }

  for (const standard of dataset.standards) {
    for (const relatedProjectId of standard.related_projects) {
      if (!projectIds.has(relatedProjectId)) {
        errors.push(
          `Standard "${standard.id}" references unknown related project "${relatedProjectId}"`
        );
      }
    }

    for (const stewardOrgId of standard.steward_organizations) {
      if (!orgIds.has(stewardOrgId)) {
        errors.push(
          `Standard "${standard.id}" references unknown steward organization "${stewardOrgId}"`
        );
      }
    }
  }

  // Declared country labels. Reported, not errors: the monthly ingest rewrites variants to the
  // canonical name, and a new label should not stop a data refresh. See src/lib/countries.ts.
  const countryLabels = Array.from(
    new Set(dataset.projects.flatMap((project) => project.deployment_countries))
  ).sort((a, b) => a.localeCompare(b));
  const countryCodes = new Set(countryLabels.flatMap((label) => resolveCountry(label)?.code ?? []));
  const variantLabels = countryLabels.filter(
    (label) => resolveCountry(label) && !isCanonicalCountryName(label)
  );
  const unrecognisedLabels = countryLabels.filter((label) => !resolveCountry(label));
  console.log(
    `  Country labels: ${countryLabels.length} distinct, ${countryCodes.size} countries and territories`
  );
  if (variantLabels.length > 0) {
    console.warn(
      `[validate-data] ⚠ ${variantLabels.length} declared country labels are not the canonical name; the next ingest rewrites them: ${variantLabels.map((label) => JSON.stringify(label)).join(", ")}`
    );
  }
  if (unrecognisedLabels.length > 0) {
    console.warn(
      `[validate-data] ⚠ ${unrecognisedLabels.length} declared country labels are not recognised; add them to src/lib/countries.ts: ${unrecognisedLabels.map((label) => JSON.stringify(label)).join(", ")}`
    );
  }

  // Organization countries, on the same terms: reported, not errors.
  const organizationCountries = withCanonicalOrganizationCountries(dataset.organizations);
  const organizationCountryValues = new Set(
    dataset.organizations.map((organization) => organization.country)
  );
  console.log(
    `  Organization countries: ${organizationCountryValues.size} distinct values, ` +
      `${new Set(organizationCountries.organizations.map((organization) => organization.country)).size} after normalisation`
  );
  const organizationVariants = organizationCountries.changes.filter(
    (change) => change.reason !== "unrecognised"
  );
  const organizationUnrecognised = organizationCountries.changes.filter(
    (change) => change.reason === "unrecognised"
  );
  if (organizationVariants.length > 0) {
    const rewrites = new Map<string, number>();
    for (const change of organizationVariants) {
      const rewrite = `${JSON.stringify(change.label)} → ${JSON.stringify(change.country)}`;
      rewrites.set(rewrite, (rewrites.get(rewrite) ?? 0) + 1);
    }
    console.warn(
      `[validate-data] ⚠ ${organizationVariants.length} organization countries are not the canonical name; the next ingest rewrites them: ${Array.from(rewrites, ([rewrite, count]) => `${rewrite} (${count})`).join(", ")}`
    );
  }
  if (organizationUnrecognised.length > 0) {
    console.warn(
      `[validate-data] ⚠ ${organizationUnrecognised.length} organization countries are not recognised; add them to src/lib/countries.ts: ${organizationUnrecognised.map((change) => `${change.organization} (${JSON.stringify(change.label)})`).join(", ")}`
    );
  }

  if (errors.length > 0) {
    console.error("\n[validate-data] Semantic errors:");
    for (const e of errors) {
      console.error(`  ✗ ${e}`);
    }
    process.exit(1);
  }

  console.log("[validate-data] ✓ Semantic validation passed");
}

main().catch((err) => {
  console.error("[validate-data] Unexpected error:", err);
  process.exit(1);
});
