import { createHash } from "node:crypto";
import type { EntityKind, GraphEntityInput } from "./types.js";

/**
 * Versioned, editable taxonomy for sectors, cross-cutting capabilities and GovStack building blocks.
 *
 * Membership is derived from exact catalogue values only. It is a metadata claim, not a capability
 * assessment, conformance finding or partnership. Missing metadata is not absence of capability.
 */

export const TAXONOMY_VERSION = "2026.12.0";

export type TaxonomyKind = "sector" | "capability" | "building_block";
export const TAXONOMY_FIELDS = [
  "dpi_domains",
  "categories",
  "subcategories",
  "tags",
  "govstack_building_blocks"
] as const;
export type TaxonomyField = (typeof TAXONOMY_FIELDS)[number];

export interface TaxonomyMatch {
  field: TaxonomyField;
  values: string[];
}

export interface TaxonomyTheme {
  id: string;
  kind: TaxonomyKind;
  label: string;
  description: string;
  matches: TaxonomyMatch[];
}

export interface TaxonomyProject extends GraphEntityInput {
  dpi_domains?: string[];
  categories?: string[];
  subcategories?: string[];
  tags?: string[];
  govstack_building_blocks?: string[];
  steward_organizations?: string[];
}

export interface TaxonomyOrganization extends GraphEntityInput {
  associated_projects?: string[];
}

export interface TaxonomySource {
  generated_at: string;
  projects: TaxonomyProject[];
  organizations: TaxonomyOrganization[];
}

export interface TaxonomyEvidence {
  id: string;
  entityKey: string;
  field: string;
  rawValue: string;
  source: string;
  retrieved_at: string;
  note: string;
}

export interface TaxonomyMembership {
  themeId: string;
  themeKind: TaxonomyKind;
  themeLabel: string;
  entityKey: string;
  entityKind: EntityKind;
  fields: string[];
  rawValues: string[];
  evidenceIds: string[];
  state: "documented" | "documented-related";
}

export interface MatrixCell {
  themeId: string;
  state: "documented" | "not-mapped";
  rawValue: string | null;
  evidenceId: string | null;
}

export interface MatrixRow {
  entityKey: string;
  projectId: string;
  projectName: string;
  cells: MatrixCell[];
}

export interface TaxonomyBuildResult {
  taxonomyVersion: string;
  themes: TaxonomyTheme[];
  memberships: TaxonomyMembership[];
  evidence: TaxonomyEvidence[];
  matrix: { columns: TaxonomyTheme[]; rows: MatrixRow[] };
  counts: Record<string, { projects: number; organizations: number }>;
  /** Project and organization IDs behind each theme count, for drill-downs. */
  members: Record<string, { projects: string[]; organizations: string[] }>;
  unmapped: { projects: string[]; organizations: string[] };
  stats: {
    projects: number;
    projectsWithTheme: number;
    projectsWithBuildingBlock: number;
    memberships: number;
    themes: number;
    matrixRows: number;
    unmappedProjects: number;
    organizationsWithTheme: number;
  };
}

const match = (field: TaxonomyField, values: string[]): TaxonomyMatch => ({ field, values });

const sector = (
  id: string,
  label: string,
  description: string,
  matches: TaxonomyMatch[]
): TaxonomyTheme => ({ id, kind: "sector", label, description, matches });

const capability = (
  id: string,
  label: string,
  description: string,
  matches: TaxonomyMatch[]
): TaxonomyTheme => ({ id, kind: "capability", label, description, matches });

const block = (id: string, label: string, value: string, description: string): TaxonomyTheme => ({
  id,
  kind: "building_block",
  label,
  description,
  matches: [match("govstack_building_blocks", [value])]
});

export const TAXONOMY_THEMES: TaxonomyTheme[] = [
  sector(
    "identity",
    "Digital identity",
    "Identity, authentication and foundational identity systems.",
    [
      match("dpi_domains", ["digital-identity"]),
      match("categories", ["Digital Identity"]),
      match("subcategories", ["Foundational ID"]),
      match("tags", ["identity-management", "digital-identity"])
    ]
  ),
  sector("civil-registration", "Civil registration", "Civil registration and vital statistics.", [
    match("dpi_domains", ["civil-registration"]),
    match("categories", ["Civil Registration"]),
    match("subcategories", ["Vital Statistics"])
  ]),
  sector(
    "payments",
    "Payments and finance",
    "Payment rails, financial inclusion and payment orchestration.",
    [
      match("dpi_domains", ["digital-payments", "financial-inclusion"]),
      match("categories", ["Financial Inclusion"]),
      match("subcategories", [
        "Payments",
        "Payment Orchestration",
        "Core Banking",
        "Financial Infrastructure"
      ]),
      match("tags", ["payments", "financial-inclusion"])
    ]
  ),
  sector(
    "social-protection",
    "Social protection",
    "Social protection delivery, G2P and programme management.",
    [
      match("dpi_domains", ["social-protection"]),
      match("categories", ["Social Protection"]),
      match("subcategories", ["G2P Delivery", "Program Delivery", "Insurance Management"]),
      match("tags", ["social-protection", "welfare"])
    ]
  ),
  sector(
    "health",
    "Digital health",
    "Clinical, public health, laboratory and health information systems.",
    [
      match("dpi_domains", ["health"]),
      match("categories", ["Health Information", "Health Financing"]),
      match("subcategories", [
        "HMIS",
        "Electronic Medical Records",
        "Hospital Information System",
        "Laboratory Information System",
        "Public Health and HMIS",
        "Supply Chain Management"
      ]),
      match("tags", [
        "healthcare",
        "health",
        "digital-health",
        "public-health-and-disease-surveillance",
        "global-health"
      ])
    ]
  ),
  sector(
    "education",
    "Education",
    "Education delivery, learning platforms and education management.",
    [
      match("dpi_domains", ["education"]),
      match("categories", ["Education"]),
      match("subcategories", [
        "Digital Learning Platform",
        "Education Management Information System"
      ]),
      match("tags", ["education", "educational-content"])
    ]
  ),
  sector(
    "government-service-delivery",
    "Government service delivery",
    "Service delivery platforms, frontline workflows and government platforms.",
    [
      match("dpi_domains", ["government-service-delivery"]),
      match("categories", ["Government Platforms", "GovTech"]),
      match("subcategories", [
        "Service Delivery",
        "Service Delivery Stack",
        "Frontline Service Delivery",
        "Frontline Case Management"
      ]),
      match("tags", ["service-delivery"])
    ]
  ),
  sector("open-data", "Open data", "Open data catalogues, portals and datasets.", [
    match("categories", ["Open Data"]),
    match("subcategories", ["Open Data Catalogue", "Open Data Platform"]),
    match("tags", ["open-data", "data-portal"])
  ]),
  sector("open-government", "Open government", "Open government and public accountability work.", [
    match("dpi_domains", ["open-government"]),
    match("categories", ["Open Government"])
  ]),
  sector(
    "data-collection",
    "Data collection",
    "Field collection, mobile forms, monitoring and assessment.",
    [
      match("categories", ["Data Collection"]),
      match("subcategories", [
        "Mobile Forms",
        "Field Operations",
        "Assessment Platform",
        "Monitoring",
        "Mapping",
        "Participatory Reporting"
      ]),
      match("tags", ["data-collection", "data-collection,-management,-and-analysis"])
    ]
  ),
  sector(
    "interoperability",
    "Interoperability and data exchange",
    "Data exchange, integration and interoperability work.",
    [
      match("dpi_domains", ["interoperability"]),
      match("categories", ["Interoperability"]),
      match("subcategories", ["Data Exchange", "Integration"]),
      match("tags", ["interoperability", "data-exchange-and-interoperability"])
    ]
  ),
  sector(
    "sovereign-infrastructure",
    "Sovereign infrastructure",
    "Cloud, hosting and sovereign infrastructure.",
    [
      match("dpi_domains", ["cloud-infrastructure"]),
      match("categories", ["Cloud Infrastructure"]),
      match("subcategories", ["Sovereign Cloud Platform"]),
      match("tags", ["cloud-service", "cloud-infrastructure"])
    ]
  ),
  sector(
    "public-procurement",
    "Public procurement",
    "Procurement, contracting and e-auction systems.",
    [
      match("dpi_domains", ["public-procurement"]),
      match("categories", ["Public Procurement"]),
      match("subcategories", ["E-Auctions Marketplace"]),
      match("tags", ["procurement"])
    ]
  ),
  sector(
    "land-administration",
    "Land administration",
    "Land tenure, mapping and land administration.",
    [
      match("categories", ["Land Administration"]),
      match("subcategories", ["Tenure Documentation"]),
      match("tags", ["land-administration"])
    ]
  ),
  sector(
    "citizen-communication",
    "Citizen communication",
    "Messaging and citizen communication workflows.",
    [
      match("dpi_domains", ["citizen-communication"]),
      match("subcategories", ["Messaging Workflows"]),
      match("tags", ["communications"])
    ]
  ),
  sector(
    "workflow-automation",
    "Workflow automation",
    "Workflow, orchestration and business process systems.",
    [
      match("dpi_domains", ["workflow"]),
      match("categories", ["Workflow Automation"]),
      match("subcategories", ["Workflow", "Workflow Automation"]),
      match("tags", ["workflow", "workflow-management"])
    ]
  ),
  capability(
    "machine-learning",
    "Machine learning",
    "A project that explicitly tags machine-learning work. This is not an AI system classification.",
    [match("categories", ["Open AI System"]), match("tags", ["machine-learning"])]
  ),
  capability(
    "accessibility",
    "Accessibility practice",
    "A project that explicitly tags accessibility work. A tag is not a WCAG conformance assessment.",
    [match("tags", ["accessibility"])]
  ),
  capability(
    "sustainability",
    "Sustainability practice",
    "A project that explicitly tags sustainability work. No sustainability assessment is inferred.",
    [match("tags", ["sustainability"])]
  ),
  capability(
    "localization",
    "Localization",
    "A project that explicitly tags localization or translation. No localization completeness is inferred.",
    [match("tags", ["localization", "translation", "i18n"])]
  ),
  capability(
    "offline-first",
    "Offline / low-bandwidth",
    "A project that explicitly tags offline-first operation. No performance or coverage claim is inferred.",
    [match("tags", ["offline-first", "low-bandwidth"])]
  ),
  capability(
    "security-supply-chain",
    "Security and supply chain",
    "A project that explicitly tags security or supply-chain practice. No security audit is inferred.",
    [match("tags", ["security", "supply-chain", "sbom"])]
  ),
  capability(
    "open-governance",
    "Open governance",
    "A project that explicitly tags open governance. No governance quality score is inferred.",
    [match("tags", ["open-governance", "governance"])]
  ),
  capability(
    "procurement-practice",
    "Procurement practice",
    "A project that explicitly tags procurement. This is a practice tag, not a procurement assessment.",
    [match("tags", ["procurement"])]
  ),
  capability(
    "data-portability",
    "Data portability",
    "A project that explicitly tags data portability. No export or migration test is implied.",
    [match("tags", ["data-portability"])]
  ),
  block(
    "block-cloud-infrastructure",
    "Cloud infrastructure",
    "Cloud Infrastructure",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-consent",
    "Consent",
    "Consent",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-digital-registries",
    "Digital registries",
    "Digital Registries",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-digital-registries-apis",
    "Digital registries APIs",
    "Digital Registries APIs",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-e-marketplace",
    "E-marketplace",
    "E-Marketplace",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-gis",
    "GIS",
    "GIS",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-identity",
    "Identity",
    "Identity",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-information-mediator",
    "Information mediator",
    "Information Mediator",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-messaging",
    "Messaging",
    "Messaging",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-payment",
    "Payment",
    "Payment",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-registration",
    "Registration",
    "Registration",
    "GovStack building block listed in project metadata; not a compliance claim."
  ),
  block(
    "block-workflow",
    "Workflow",
    "Workflow",
    "GovStack building block listed in project metadata; not a compliance claim."
  )
];

const BUILDING_BLOCKS = TAXONOMY_THEMES.filter((theme) => theme.kind === "building_block");
const norm = (value: string) => value.normalize("NFKC").trim().toLowerCase();
const splitValues = (values: string[]) =>
  values.flatMap((value) =>
    value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
  );

function evidenceId(entityKey: string, themeId: string, field: string, rawValue: string): string {
  return `tx-${createHash("sha1").update(`${entityKey}|${themeId}|${field}|${rawValue}`).digest("hex").slice(0, 16)}`;
}

function fieldValues(project: TaxonomyProject, field: TaxonomyField): string[] {
  if (field === "subcategories") return splitValues(project.subcategories ?? []);
  return project[field] ?? [];
}

export function buildTaxonomy(source: TaxonomySource): TaxonomyBuildResult {
  const memberships = new Map<string, TaxonomyMembership>();
  const evidence = new Map<string, TaxonomyEvidence>();
  const projectMemberships = new Map<string, Set<string>>();

  for (const project of source.projects) {
    const entityKey = `project:${project.id}`;
    for (const theme of TAXONOMY_THEMES) {
      for (const matchDefinition of theme.matches) {
        const allowed = new Set(matchDefinition.values.map(norm));
        for (const rawValue of fieldValues(project, matchDefinition.field)) {
          if (!allowed.has(norm(rawValue))) continue;
          const key = `${theme.id}|${entityKey}`;
          const evidenceKey = evidenceId(entityKey, theme.id, matchDefinition.field, rawValue);
          if (!evidence.has(evidenceKey)) {
            evidence.set(evidenceKey, {
              id: evidenceKey,
              entityKey,
              field: matchDefinition.field,
              rawValue,
              source: "data/processed/atlas.json",
              retrieved_at: source.generated_at,
              note: "Exact catalogue value matched to a taxonomy theme; this is not a capability assessment."
            });
          }
          const existing = memberships.get(key);
          if (existing) {
            if (!existing.fields.includes(matchDefinition.field))
              existing.fields.push(matchDefinition.field);
            if (!existing.rawValues.includes(rawValue)) existing.rawValues.push(rawValue);
            if (!existing.evidenceIds.includes(evidenceKey)) existing.evidenceIds.push(evidenceKey);
          } else {
            memberships.set(key, {
              themeId: theme.id,
              themeKind: theme.kind,
              themeLabel: theme.label,
              entityKey,
              entityKind: "project",
              fields: [matchDefinition.field],
              rawValues: [rawValue],
              evidenceIds: [evidenceKey],
              state: theme.kind === "building_block" ? "documented" : "documented-related"
            });
          }
          if (!projectMemberships.has(project.id)) projectMemberships.set(project.id, new Set());
          projectMemberships.get(project.id)!.add(theme.id);
        }
      }
    }
  }

  const membershipList = Array.from(memberships.values()).sort(
    (left, right) =>
      left.themeId.localeCompare(right.themeId) || left.entityKey.localeCompare(right.entityKey)
  );

  const members: Record<string, { projects: string[]; organizations: string[] }> = {};
  for (const theme of TAXONOMY_THEMES) {
    members[theme.id] = { projects: [], organizations: [] };
  }
  for (const membership of membershipList) {
    if (membership.entityKind !== "project") continue;
    members[membership.themeId].projects.push(membership.entityKey.replace("project:", ""));
  }

  let organizationsWithTheme = 0;
  for (const organization of source.organizations) {
    const associated = new Set(organization.associated_projects ?? []);
    for (const project of source.projects) {
      if ((project.steward_organizations ?? []).includes(organization.id))
        associated.add(project.id);
    }
    const themeIds = new Set<string>();
    for (const projectId of associated) {
      for (const themeId of projectMemberships.get(projectId) ?? []) themeIds.add(themeId);
    }
    if (themeIds.size > 0) organizationsWithTheme += 1;
    for (const themeId of themeIds) {
      if (members[themeId]) members[themeId].organizations.push(organization.id);
    }
  }

  const counts: Record<string, { projects: number; organizations: number }> = {};
  for (const theme of TAXONOMY_THEMES) {
    members[theme.id].projects.sort();
    members[theme.id].organizations.sort();
    counts[theme.id] = {
      projects: members[theme.id].projects.length,
      organizations: members[theme.id].organizations.length
    };
  }

  const blockProjects = source.projects.filter(
    (project) => (project.govstack_building_blocks ?? []).length > 0
  );
  const matrixRows: MatrixRow[] = blockProjects.map((project) => {
    const entityKey = `project:${project.id}`;
    const cells = BUILDING_BLOCKS.map((theme) => {
      const membership = membershipList.find(
        (item) => item.themeId === theme.id && item.entityKey === entityKey
      );
      return {
        themeId: theme.id,
        state: membership ? "documented" : "not-mapped",
        rawValue: membership ? membership.rawValues[0] : null,
        evidenceId: membership ? membership.evidenceIds[0] : null
      } satisfies MatrixCell;
    });
    return { entityKey, projectId: project.id, projectName: project.name, cells };
  });

  const unmappedProjects = source.projects
    .filter((project) => !projectMemberships.has(project.id))
    .map((project) => project.id)
    .sort();
  return {
    taxonomyVersion: TAXONOMY_VERSION,
    themes: TAXONOMY_THEMES,
    memberships: membershipList,
    evidence: Array.from(evidence.values()).sort((left, right) => left.id.localeCompare(right.id)),
    matrix: { columns: BUILDING_BLOCKS, rows: matrixRows },
    counts,
    members,
    unmapped: {
      projects: unmappedProjects,
      organizations: [] // Organization membership is a rollup of project membership; no org-only invention.
    },
    stats: {
      projects: source.projects.length,
      projectsWithTheme: source.projects.filter((project) => projectMemberships.has(project.id))
        .length,
      projectsWithBuildingBlock: blockProjects.length,
      memberships: membershipList.length,
      themes: TAXONOMY_THEMES.length,
      matrixRows: matrixRows.length,
      unmappedProjects: unmappedProjects.length,
      organizationsWithTheme
    }
  };
}
