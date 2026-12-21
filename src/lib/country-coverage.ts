/**
 * Wording for a project's declared country coverage, kept apart from its deployment records.
 *
 * `project.deployment_countries` is the list of countries in a project's source record, most often
 * declared to the DPG Registry. Nobody has checked it, and a country on it says nothing about who
 * runs the software there. Sourced deployment records (`dataset.deployments`) are different: each
 * names a government body, a status and a source. The site shows the two separately, and these
 * helpers keep its wording the same wherever either appears.
 */
import { resolveCountry } from "./countries";
import type { Deployment, Project } from "./schema";

export const DECLARED_COVERAGE_LABEL = "Declared country coverage";

export const DECLARED_COVERAGE_CAVEAT =
  "Not verified. A listed country does not establish an active or government deployment.";

const STATUS_ORDER: Deployment["deployment_status"][] = ["active", "pilot", "planned", "retired"];

/** The source named in the provenance of a project's country list, or null when none is recorded. */
export function declaredCoverageSource(project: Pick<Project, "provenance">): string | null {
  const source = project.provenance?.deployment_countries?.[0]?.source?.trim();
  return source ? source : null;
}

export function deploymentRecordsFor(projectId: string, deployments: Deployment[]): Deployment[] {
  return deployments.filter((deployment) => deployment.project === projectId);
}

/**
 * A count of sourced deployment records with their statuses, such as
 * "1 sourced deployment record (pilot)" or "3 sourced deployment records (2 active, 1 pilot)".
 */
export function deploymentRecordPhrase(records: Deployment[]): string {
  if (records.length === 0) return "No sourced deployment records";
  const counts = STATUS_ORDER.map((status) => ({
    status,
    count: records.filter((record) => record.deployment_status === status).length
  })).filter(({ count }) => count > 0);
  const statuses =
    counts.length === 1 && counts[0].count === records.length
      ? counts[0].status
      : counts.map(({ status, count }) => `${count} ${status}`).join(", ");
  const noun = records.length === 1 ? "record" : "records";
  return `${records.length} sourced deployment ${noun} (${statuses})`;
}

/** The homepage label for `declaredCountryCount`. */
export const DECLARED_COUNTRY_TOTAL_LABEL = "Countries and territories";

/**
 * Distinct countries and territories across all projects' declared lists, counted by ISO 3166-1
 * code (src/lib/countries.ts). Spelling variants of a country count once, and a subdivision such as
 * Scotland counts as its country. Territories with their own code, such as Hong Kong, count
 * separately, hence "and territories". A label the table does not recognise is not counted; the
 * ingest log and `npm run validate:data` report it.
 */
export function declaredCountryCount(projects: Pick<Project, "deployment_countries">[]): number {
  const codes = new Set<string>();
  for (const project of projects) {
    for (const label of project.deployment_countries) {
      const country = resolveCountry(label);
      if (country) codes.add(country.code);
    }
  }
  return codes.size;
}
