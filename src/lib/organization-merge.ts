import type { Organization } from "./schema.js";
import { findOrganizationMatch, mergeOrganizationRecords } from "./organization.js";

/**
 * Merge incoming organizations into the curated seed. Exact IDs win; otherwise an explicit alias,
 * official domain or GitHub org plus a strongly overlapping name can match. Name/domain evidence
 * alone is not used for automatic merges in the audit.
 */
export function mergeOrganizationLists(
  seed: Organization[],
  incoming: Organization[]
): Organization[] {
  const merged = [...seed];
  for (const organization of incoming) {
    const exact = merged.find((candidate) => candidate.id === organization.id);
    if (exact) {
      const index = merged.indexOf(exact);
      merged[index] = mergeOrganizationRecords(exact, organization);
      continue;
    }
    const match = findOrganizationMatch(merged, organization);
    if (match) {
      const index = merged.indexOf(match);
      merged[index] = mergeOrganizationRecords(match, organization);
      continue;
    }
    merged.push(organization);
  }
  return merged;
}
