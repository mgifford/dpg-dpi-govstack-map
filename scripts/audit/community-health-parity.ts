/**
 * Check that the built HTML, projects.json and projects.csv agree with the stored assessment.
 * Run after `npm run build`.
 *
 *   ./node_modules/.bin/tsx scripts/audit/community-health-parity.ts
 */

import { readFileSync } from "node:fs";
import path from "node:path";

const ID = "chamilo";
const ATLAS = path.resolve("data/processed/atlas.json");
const PROJECTS = path.resolve("public/api/projects.json");
const CSV = path.resolve("public/api/projects.csv");
const HTML = path.resolve(`dist/projects/${ID}/index.html`);

function parseCsvRow(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        current += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      fields.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  fields.push(current);
  return fields;
}

function csvRecord(id: string): Record<string, string> {
  const lines = readFileSync(CSV, "utf8").split(/\r?\n/);
  const headers = parseCsvRow(lines[0]);
  const line = lines.find((candidate) => candidate.startsWith(`"${id}",`));
  if (!line) throw new Error(`No CSV row for ${id}`);
  const values = parseCsvRow(line);
  return Object.fromEntries(headers.map((header, index) => [header, values[index] ?? ""]));
}

function main(): void {
  const atlas = JSON.parse(readFileSync(ATLAS, "utf8"));
  const projects = JSON.parse(readFileSync(PROJECTS, "utf8"));
  const html = readFileSync(HTML, "utf8");
  const csv = csvRecord(ID);

  const stored = atlas.projects.find((project: { id: string }) => project.id === ID);
  const api = projects.projects.find((project: { id: string }) => project.id === ID);
  if (!stored || !api) throw new Error(`Missing ${ID} in atlas.json or projects.json`);

  const storedAssessment = stored.community_health.assessment;
  const apiAssessment = api.community_health.assessment;
  const accessibility = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "accessibility")
    .signals.find((signal: { metric: string }) => signal.metric === "accessibility");
  const closure = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "responsiveness")
    .signals.find((signal: { metric: string }) => signal.metric === "issue_closure_rate");
  const concentration = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "contributor_health")
    .signals.find((signal: { metric: string }) => signal.metric === "contributor_concentration");
  const scorecard = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "sustainability")
    .signals.find((signal: { metric: string }) => signal.metric === "openssf_scorecard");
  const median = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "responsiveness")
    .signals.find((signal: { metric: string }) => signal.metric === "median_issue_response_hours");
  const stale = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "responsiveness")
    .signals.find((signal: { metric: string }) => signal.metric === "open_issue_age");
  const vulnerable = storedAssessment.dimensions
    .find((dimension: { key: string }) => dimension.key === "sustainability")
    .signals.find((signal: { metric: string }) => signal.metric === "vulnerable_dependencies");

  const checks: { name: string; ok: boolean; detail: string }[] = [
    {
      name: "JSON assessment is the same snapshot",
      ok: JSON.stringify(storedAssessment) === JSON.stringify(apiAssessment),
      detail: "atlas.json and projects.json assessment match"
    },
    {
      name: "Coverage agrees in JSON and CSV",
      ok:
        csv.community_health_coverage === storedAssessment.coverage.label &&
        html.includes(storedAssessment.coverage.label),
      detail: storedAssessment.coverage.label
    },
    {
      name: "Accessibility is not assessed everywhere",
      ok:
        accessibility.state === "not-assessed" &&
        accessibility.value === null &&
        csv.accessibility_state === "not-assessed" &&
        csv.accessibility_display === "Not assessed" &&
        html.includes("Not assessed"),
      detail: accessibility.display
    },
    {
      name: "No numeric accessibility score is shown",
      ok: !html.includes("Accessibility Score"),
      detail: "HTML has no Accessibility Score row"
    },
    {
      name: "Issue closure keeps its sample",
      ok:
        closure.sample.numerator === Number(csv.issue_closure_numerator) &&
        closure.sample.denominator === Number(csv.issue_closure_denominator) &&
        closure.sample.size === Number(csv.issue_closure_sample_size) &&
        html.includes("2,322 of 2,730"),
      detail: closure.display
    },
    {
      name: "Top-contributor share agrees in JSON, CSV and HTML",
      ok:
        Number(csv.top_contributor_share) === concentration.value &&
        csv.top_contributor_share_state === concentration.state &&
        html.includes("35% of commits came from the top contributor"),
      detail: concentration.display
    },
    {
      name: "OpenSSF Scorecard agrees in JSON, CSV and HTML",
      ok:
        Number(csv.openssf_scorecard) === scorecard.value &&
        csv.openssf_scorecard_state === scorecard.state &&
        html.includes("3/10"),
      detail: scorecard.display
    },
    {
      name: "First-response sample agrees in JSON, CSV and HTML",
      ok:
        Number(csv.median_issue_response_hours) === median.value &&
        Number(csv.median_issue_response_sample_size) === median.sample?.size &&
        Number(csv.median_issue_response_issues_sampled) === median.sample?.denominator &&
        html.includes("177.9 hours median first response"),
      detail: median.display
    },
    {
      name: "Stale issue count agrees in JSON, CSV and HTML",
      ok:
        Number(csv.stale_open_issue_count) === stale.value &&
        csv.stale_open_issue_state === stale.state &&
        html.includes("174 open issues with no update since 2026-06-10"),
      detail: stale.display
    },
    {
      name: "Vulnerable dependency count agrees in JSON, CSV and HTML",
      ok:
        Number(csv.vulnerable_dependency_packages) === vulnerable.sample?.numerator &&
        csv.vulnerable_dependency_state === vulnerable.state &&
        html.includes("33 of 1,567 SBOM packages have known OSV advisories"),
      detail: vulnerable.display
    },
    {
      name: "Zero-hour response is not reported as a measurement",
      ok:
        median.value != null
          ? Number(csv.median_issue_response_hours) === median.value &&
            !html.includes("0 hours median first response")
          : csv.median_issue_response_state === "unavailable" &&
            csv.median_issue_response_display.includes("placeholder"),
      detail: csv.median_issue_response_display
    },
    {
      name: "Adoption is separated from health",
      ok:
        html.includes("Ecosystem and adoption (context, not a health score)") &&
        storedAssessment.dimensions.some(
          (dimension: { key: string; in_community_health: boolean }) =>
            dimension.key === "adoption" && dimension.in_community_health === false
        ),
      detail: "Adoption has in_community_health false and its own heading"
    },
    {
      name: "Snapshot date is shown",
      ok:
        storedAssessment.snapshot.checked_at != null &&
        html.includes(storedAssessment.snapshot.checked_at.slice(0, 10)),
      detail: storedAssessment.snapshot.checked_at
    }
  ];

  let failed = false;
  for (const check of checks) {
    console.log(`${check.ok ? "✓" : "✗"} ${check.name} — ${check.detail}`);
    if (!check.ok) failed = true;
  }

  if (failed) {
    console.error(
      "\n[community-health-parity] HTML, JSON and CSV disagree on at least one snapshot value."
    );
    process.exit(1);
  }
  console.log("\n[community-health-parity] HTML, JSON and CSV agree on the Chamilo snapshot.");
}

main();
