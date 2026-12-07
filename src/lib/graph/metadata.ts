import { createHash } from "node:crypto";
import type { EntityKind, GraphEntityInput } from "./types.js";

/**
 * Metadata-derived relationships.
 *
 * These are DERIVED from catalogue fields. They are not recorded relationships, not evidence of
 * integration, and not a partnership or compatibility claim. Every edge points at an evidence record
 * that preserves the field, raw value and snapshot date.
 */

export interface MetadataProject extends GraphEntityInput {
  related_projects?: string[];
  steward_organizations?: string[];
  standards_alignment?: string[];
  interoperability_frameworks?: string[];
}

export interface MetadataOrganization extends GraphEntityInput {
  associated_projects?: string[];
  partnerships?: string[];
}

export interface MetadataStandard extends GraphEntityInput {
  steward_organizations?: string[];
  related_projects?: string[];
}

export interface MetadataSource {
  generated_at: string;
  projects: MetadataProject[];
  organizations: MetadataOrganization[];
  standards: MetadataStandard[];
}

export interface EvidenceRecord {
  id: string;
  entity_kind: EntityKind;
  entity_id: string;
  field: string;
  raw_value: string;
  source: string;
  retrieved_at: string;
  derivation: "catalogue metadata";
  note: string;
}

export type MetadataPredicate =
  | "related_in_metadata"
  | "has_steward"
  | "associated_with_project"
  | "listed_partnership"
  | "standard_stewarded_by"
  | "standard_related_to_project"
  | "lists_standard_alignment"
  | "lists_framework";

export interface MetadataEdge {
  id: string;
  layer: "metadata";
  predicate: MetadataPredicate;
  predicateLabel: string;
  direction: "directed" | "symmetric";
  sourceKey: string;
  targetKey: string;
  sourceKind: EntityKind;
  targetKind: EntityKind;
  asserted_by: string;
  evidenceIds: string[];
  fields: string[];
  rawValues: string[];
  note: string;
}

export interface MetadataUnresolved {
  field: string;
  value: string;
  count: number;
}

export interface MetadataBuildResult {
  edges: MetadataEdge[];
  evidence: EvidenceRecord[];
  unresolved: MetadataUnresolved[];
  stats: {
    edges: number;
    byPredicate: { predicate: MetadataPredicate; count: number }[];
    evidence: number;
    unresolved: number;
  };
}

const PREDICATE_LABELS: Record<MetadataPredicate, string> = {
  related_in_metadata: "Related in metadata",
  has_steward: "Has steward",
  associated_with_project: "Associated with project",
  listed_partnership: "Listed partnership",
  standard_stewarded_by: "Standard stewarded by",
  standard_related_to_project: "Standard related to project",
  lists_standard_alignment: "Lists standard alignment",
  lists_framework: "Lists framework"
};

const PREDICATE_DIRECTION: Record<MetadataPredicate, "directed" | "symmetric"> = {
  related_in_metadata: "symmetric",
  has_steward: "directed",
  associated_with_project: "directed",
  listed_partnership: "symmetric",
  standard_stewarded_by: "directed",
  standard_related_to_project: "directed",
  lists_standard_alignment: "directed",
  lists_framework: "directed"
};

const STANDARD_ALIASES: Record<string, string[]> = {
  fhir: ["fhir", "hl7 fhir"],
  "wcag-2-2": ["wcag 2.2", "wcag 2.2 aa", "wcag-2-2"],
  dcat: ["dcat", "data catalog vocabulary"],
  "iso-20022": ["iso 20022", "iso-20022"],
  openehr: ["openehr", "open ehr"],
  openhie: ["openhie", "open hie"],
  "un-sdgs": [
    "un sdgs",
    "sdgs",
    "sustainable development goals",
    "un sustainable development goals"
  ],
  "w3c-did": ["w3c did", "decentralized identifiers", "did"],
  "privacy-principles": ["privacy principles"],
  "web-sustainability-guidelines": ["web sustainability guidelines", "wsg"]
};

export function normalizeLabel(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function evidenceId(kind: EntityKind, id: string, field: string, rawValue: string): string {
  return `ev-${createHash("sha1").update(`${kind}|${id}|${field}|${rawValue}`).digest("hex").slice(0, 16)}`;
}

function addEvidence(
  records: Map<string, EvidenceRecord>,
  kind: EntityKind,
  id: string,
  field: string,
  rawValue: string,
  generatedAt: string
): string {
  const recordId = evidenceId(kind, id, field, rawValue);
  if (!records.has(recordId)) {
    records.set(recordId, {
      id: recordId,
      entity_kind: kind,
      entity_id: id,
      field,
      raw_value: rawValue,
      source: "data/processed/atlas.json",
      retrieved_at: generatedAt,
      derivation: "catalogue metadata",
      note: "Catalogue field value; this is not an audit or a claim of integration."
    });
  }
  return recordId;
}

function standardAliasMap(standards: MetadataStandard[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const standard of standards) {
    map.set(normalizeLabel(standard.id), standard.id);
    map.set(normalizeLabel(standard.name), standard.id);
    for (const alias of STANDARD_ALIASES[standard.id] ?? []) {
      map.set(normalizeLabel(alias), standard.id);
    }
  }
  return map;
}

function addEdge(
  edges: Map<string, MetadataEdge>,
  predicate: MetadataPredicate,
  sourceKey: string,
  targetKey: string,
  sourceKind: EntityKind,
  targetKind: EntityKind,
  assertedBy: string,
  evidence: string,
  field: string,
  rawValue: string,
  note: string
): void {
  const symmetric = PREDICATE_DIRECTION[predicate] === "symmetric";
  const pair = symmetric ? [sourceKey, targetKey].sort().join("<->") : `${sourceKey}->${targetKey}`;
  const key = `${predicate}|${pair}`;
  const existing = edges.get(key);
  if (existing) {
    if (!existing.evidenceIds.includes(evidence)) existing.evidenceIds.push(evidence);
    if (!existing.fields.includes(field)) existing.fields.push(field);
    if (!existing.rawValues.includes(rawValue)) existing.rawValues.push(rawValue);
    return;
  }
  edges.set(key, {
    id: `meta:${predicate}:${pair}`,
    layer: "metadata",
    predicate,
    predicateLabel: PREDICATE_LABELS[predicate],
    direction: symmetric ? "symmetric" : "directed",
    sourceKey,
    targetKey,
    sourceKind,
    targetKind,
    asserted_by: assertedBy,
    evidenceIds: [evidence],
    fields: [field],
    rawValues: [rawValue],
    note
  });
}

export function buildMetadataGraph(source: MetadataSource): MetadataBuildResult {
  const projects = new Set(source.projects.map((project) => project.id));
  const organizations = new Set(source.organizations.map((organization) => organization.id));
  const aliasMap = standardAliasMap(source.standards);
  const edges = new Map<string, MetadataEdge>();
  const evidence = new Map<string, EvidenceRecord>();
  const unresolved = new Map<string, number>();

  const recordUnresolved = (field: string, value: string): void => {
    const key = `${field}|${value}`;
    unresolved.set(key, (unresolved.get(key) ?? 0) + 1);
  };

  for (const project of source.projects) {
    const generatedAt = source.generated_at;
    for (const target of project.related_projects ?? []) {
      if (projects.has(target)) {
        addEdge(
          edges,
          "related_in_metadata",
          `project:${project.id}`,
          `project:${target}`,
          "project",
          "project",
          project.id,
          addEvidence(evidence, "project", project.id, "related_projects", target, generatedAt),
          "projects.related_projects",
          target,
          "The source project lists this project as related. Symmetric for discovery; it is not a recorded relationship."
        );
      } else {
        recordUnresolved("projects.related_projects", target);
      }
    }
    for (const target of project.steward_organizations ?? []) {
      if (organizations.has(target)) {
        addEdge(
          edges,
          "has_steward",
          `project:${project.id}`,
          `organization:${target}`,
          "project",
          "organization",
          project.id,
          addEvidence(
            evidence,
            "project",
            project.id,
            "steward_organizations",
            target,
            generatedAt
          ),
          "projects.steward_organizations",
          target,
          "The project metadata names this steward. This is not a governance finding."
        );
      } else {
        recordUnresolved("projects.steward_organizations", target);
      }
    }
    for (const value of project.standards_alignment ?? []) {
      const standardId = aliasMap.get(normalizeLabel(value));
      if (standardId) {
        addEdge(
          edges,
          "lists_standard_alignment",
          `project:${project.id}`,
          `standard:${standardId}`,
          "project",
          "standard",
          project.id,
          addEvidence(evidence, "project", project.id, "standards_alignment", value, generatedAt),
          "projects.standards_alignment",
          value,
          "The project lists this alignment. It is not evidence of conformance, testing or implementation."
        );
      } else {
        recordUnresolved("projects.standards_alignment", value);
      }
    }
    for (const value of project.interoperability_frameworks ?? []) {
      const standardId = aliasMap.get(normalizeLabel(value));
      if (standardId) {
        addEdge(
          edges,
          "lists_framework",
          `project:${project.id}`,
          `standard:${standardId}`,
          "project",
          "standard",
          project.id,
          addEvidence(
            evidence,
            "project",
            project.id,
            "interoperability_frameworks",
            value,
            generatedAt
          ),
          "projects.interoperability_frameworks",
          value,
          "The project lists this framework. It is not a tested interoperability claim."
        );
      } else {
        recordUnresolved("projects.interoperability_frameworks", value);
      }
    }
  }

  for (const organization of source.organizations) {
    const generatedAt = source.generated_at;
    for (const target of organization.associated_projects ?? []) {
      if (projects.has(target)) {
        addEdge(
          edges,
          "associated_with_project",
          `organization:${organization.id}`,
          `project:${target}`,
          "organization",
          "project",
          organization.id,
          addEvidence(
            evidence,
            "organization",
            organization.id,
            "associated_projects",
            target,
            generatedAt
          ),
          "organizations.associated_projects",
          target,
          "The organization metadata lists this associated project. This is not a governance finding."
        );
      } else {
        recordUnresolved("organizations.associated_projects", target);
      }
    }
    for (const target of organization.partnerships ?? []) {
      if (organizations.has(target)) {
        addEdge(
          edges,
          "listed_partnership",
          `organization:${organization.id}`,
          `organization:${target}`,
          "organization",
          "organization",
          organization.id,
          addEvidence(
            evidence,
            "organization",
            organization.id,
            "partnerships",
            target,
            generatedAt
          ),
          "organizations.partnerships",
          target,
          "The organization metadata lists this partnership. It is not a newly inferred partnership."
        );
      } else {
        recordUnresolved("organizations.partnerships", target);
      }
    }
  }

  for (const standard of source.standards) {
    const generatedAt = source.generated_at;
    for (const target of standard.steward_organizations ?? []) {
      if (organizations.has(target)) {
        addEdge(
          edges,
          "standard_stewarded_by",
          `standard:${standard.id}`,
          `organization:${target}`,
          "standard",
          "organization",
          standard.id,
          addEvidence(
            evidence,
            "standard",
            standard.id,
            "steward_organizations",
            target,
            generatedAt
          ),
          "standards.steward_organizations",
          target,
          "The standard metadata names this steward. This is not a conformance claim."
        );
      } else {
        recordUnresolved("standards.steward_organizations", target);
      }
    }
    for (const target of standard.related_projects ?? []) {
      if (projects.has(target)) {
        addEdge(
          edges,
          "standard_related_to_project",
          `standard:${standard.id}`,
          `project:${target}`,
          "standard",
          "project",
          standard.id,
          addEvidence(evidence, "standard", standard.id, "related_projects", target, generatedAt),
          "standards.related_projects",
          target,
          "The standard metadata lists this project. This is not a conformance or implementation claim."
        );
      } else {
        recordUnresolved("standards.related_projects", target);
      }
    }
  }

  const edgeList = Array.from(edges.values()).sort((left, right) =>
    left.id.localeCompare(right.id)
  );
  const byPredicate = new Map<MetadataPredicate, number>();
  for (const edge of edgeList)
    byPredicate.set(edge.predicate, (byPredicate.get(edge.predicate) ?? 0) + 1);
  const unresolvedList = Array.from(unresolved, ([key, count]) => {
    const separator = key.indexOf("|");
    const field = separator === -1 ? key : key.slice(0, separator);
    const value = separator === -1 ? "" : key.slice(separator + 1);
    return { field, value, count };
  }).sort(
    (left, right) =>
      right.count - left.count ||
      left.field.localeCompare(right.field) ||
      left.value.localeCompare(right.value)
  );

  return {
    edges: edgeList,
    evidence: Array.from(evidence.values()).sort((left, right) => left.id.localeCompare(right.id)),
    unresolved: unresolvedList,
    stats: {
      edges: edgeList.length,
      byPredicate: Array.from(byPredicate, ([predicate, count]) => ({ predicate, count })).sort(
        (left, right) => right.count - left.count || left.predicate.localeCompare(right.predicate)
      ),
      evidence: evidence.size,
      unresolved: unresolvedList.reduce((sum, item) => sum + item.count, 0)
    }
  };
}
