import type { EntityKind } from "./types.js";

export interface RelationshipOverride {
  sourceKind: EntityKind;
  targetKind: EntityKind;
  /** True when the reviewed record should be drawn project/entity → steward/entity. */
  swapped: boolean;
  directionReviewed: boolean;
  note: string;
}

export function relationshipKey(source: string, type: string, target: string): string {
  return `${source}|${type}|${target}`;
}

const swappedStewardship = (key: string): [string, RelationshipOverride] => [
  key,
  {
    sourceKind: "project",
    targetKind: "organization",
    swapped: true,
    directionReviewed: true,
    note: "Evidence names the organisation as steward or maintainer; the reviewed direction is project → organisation."
  }
];

const directProjectToOrganization = (key: string, note: string): [string, RelationshipOverride] => [
  key,
  {
    sourceKind: "project",
    targetKind: "organization",
    swapped: false,
    directionReviewed: true,
    note
  }
];

const directProjectToProject = (key: string, note: string): [string, RelationshipOverride] => [
  key,
  {
    sourceKind: "project",
    targetKind: "project",
    swapped: false,
    directionReviewed: true,
    note
  }
];

const directProjectToStandard = (key: string, note: string): [string, RelationshipOverride] => [
  key,
  {
    sourceKind: "project",
    targetKind: "standard",
    swapped: false,
    directionReviewed: true,
    note
  }
];

/**
 * Reviewed legacy relationship overrides.
 *
 * These exist because project and organization IDs overlap. They are keyed by the raw
 * `source|predicate|target` tuple, not by a global precedence rule. A row not listed here and
 * with more than one possible endpoint kind is excluded from the graph and reported.
 */
export const RELATIONSHIP_OVERRIDES: Record<string, RelationshipOverride> = Object.fromEntries([
  // Organisation → project stewardship/ maintenance records. The evidence says the
  // organisation stewards the project, so the reviewed arrow is project → organisation.
  ...[
    "drupal-association|governed_by|drupal",
    "mojaloop-foundation|governed_by|mojaloop",
    "university-of-oslo|maintained_by|dhis2",
    "niis|governed_by|x-road",
    "openimis-initiative|governed_by|openimis",
    "viamo|maintained_by|rapidpro",
    "bahmni-coalition|governed_by|bahmni",
    "egov-foundation|governed_by|digit",
    "ekstep-foundation|governed_by|sunbird",
    "openg2p-foundation|governed_by|openg2p",
    "unesco|governed_by|openemis",
    "openlmis-initiative|governed_by|openlmis",
    "scs-community|governed_by|sovereign-cloud-stack",
    "baserow-company|maintained_by|baserow",
    "mifos-initiative|governed_by|mifos-payment-hub-ee",
    "odk-community|governed_by|odk",
    "gnu-solidario|governed_by|gnu-health",
    "ona|maintained_by|opensrp",
    "dimagi|maintained_by|commcare",
    "openelis-global-foundation|governed_by|openelis-global",
    "ushahidi-org|governed_by|ushahidi",
    "fao|governed_by|opentenure",
    "apache-software-foundation|governed_by|apache-fineract",
    "camunda|governed_by|camunda-platform",
    "diia-engine-programme|governed_by|diia-engine"
  ].map(swappedStewardship),
  // Raw IDs shared by a project and an organization. The evidence says the project is
  // stewarded by the organisation, so the source and target kinds differ even when the raw ID
  // is the same.
  ...[
    "opencrvs|governed_by|opencrvs",
    "kobotoolbox|governed_by|kobotoolbox",
    "openfn|governed_by|openfn",
    "prozorro-sale|governed_by|prozorro-sale"
  ].map((key) =>
    directProjectToOrganization(
      key,
      "The raw ID is shared by a project and an organization; the evidence names the project as the stewarded platform and the organisation as steward."
    )
  ),
  // Ambiguous project/project or project/standard records reviewed from their evidence.
  ...[
    "opencrvs|integrates_with|mosip",
    "bahmni|implements|openmrs",
    "openfn|integrates_with|opensrp",
    "mosip|integrates_with|openspp",
    "mojaloop|integrates_with|openspp",
    "openg2p|aligned_with|openspp",
    "kobotoolbox|aligned_with|odk",
    "prozorro-sale|aligned_with|x-road"
  ].map((key) =>
    directProjectToProject(
      key,
      "The raw ID is shared by a project and an organization; the evidence is a project-to-project relationship."
    )
  ),
  ...["bahmni|participates_in|openhie", "openfn|participates_in|openhie"].map((key) =>
    directProjectToStandard(
      key,
      "The raw ID is shared by a project and an organization; the evidence is a project-to-standard participation record."
    )
  )
]);
