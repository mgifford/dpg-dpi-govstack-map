import type { AtlasDataset } from "../schema.js";
import { buildTaxonomy, type TaxonomyBuildResult } from "./taxonomy.js";

export const CAPABILITIES_API_VERSION = "1.0.0";

export interface SerializedCapabilities extends TaxonomyBuildResult {
  schema_version: string;
  generated_at: string;
  source_snapshot: {
    projects: number;
    organizations: number;
    standards: number;
    relationships: number;
  };
  method: {
    mapping_policy: string;
    state_policy: string;
    organization_policy: string;
  };
}

export function serializeCapabilities(dataset: AtlasDataset): SerializedCapabilities {
  const taxonomy = buildTaxonomy(dataset);
  return {
    schema_version: CAPABILITIES_API_VERSION,
    generated_at: dataset.generated_at,
    source_snapshot: {
      projects: dataset.projects.length,
      organizations: dataset.organizations.length,
      standards: dataset.standards.length,
      relationships: dataset.relationships.length
    },
    method: {
      mapping_policy:
        "Membership is derived from exact catalogue values only. No substring matching, score or repository signal is used.",
      state_policy:
        "Building-block cells are documented (listed in metadata) or not-mapped. Not-mapped is not evidence that a capability is absent.",
      organization_policy:
        "Organization counts are rollups of explicitly associated or stewarded projects. They do not create organization-to-organization links."
    },
    ...taxonomy
  };
}

export function capabilitiesCsv(taxonomy: TaxonomyBuildResult): string {
  const header = [
    "project_id",
    "project_name",
    ...taxonomy.matrix.columns.map((column) => column.id)
  ];
  const rows = taxonomy.matrix.rows.map((row) => [
    row.projectId,
    row.projectName,
    ...row.cells.map((cell) => cell.state)
  ]);
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
  return [header, ...rows].map((row) => row.map(escape).join(",")).join("\n") + "\n";
}
