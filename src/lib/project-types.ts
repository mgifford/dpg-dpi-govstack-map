import type { Project } from "./schema";

/**
 * Expansions for project type flags shown as abbreviations. A flag lives in `project_types`;
 * `project_type` is the primary one. A registered DPG that is also Open Health Stack software
 * has project_type "DPG" and project_types ["DPG", "OHS"].
 */
export const PROJECT_TYPE_LABELS: Readonly<Record<string, string>> = {
  DPG: "Digital Public Good",
  DPI: "Digital Public Infrastructure",
  OHS: "Open Health Stack",
  AIC: "AI Commons"
};

/** The types that lead an organization's summary, in this order; any other type follows them. */
export const SUPPORT_TYPE_ORDER: readonly string[] = ["DPG", "DPI", "OHS", "AIC"];

/** A project type and how many projects have it. */
export interface TypeCount {
  type: string;
  count: number;
}

/** Every type of a project, primary first, without repeats. */
export function projectTypesOf(project: Pick<Project, "project_type" | "project_types">): string[] {
  return Array.from(
    new Set([project.project_type, ...(project.project_types ?? [])].filter(Boolean))
  );
}

/** The expansion of an abbreviated type ("OHS" → "Open Health Stack"), or "" when it has none. */
export function projectTypeLabel(type: string): string {
  return PROJECT_TYPE_LABELS[type] ?? "";
}

/** Text for a filter option: "OHS — Open Health Stack", or the type itself. */
export function projectTypeOptionLabel(type: string): string {
  const label = projectTypeLabel(type);
  return label ? `${type} — ${label}` : type;
}

/** Badge class for a type; "Government OSS" becomes "badge--government-oss". */
export function projectTypeBadgeClass(type: string): string {
  const slug = type
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `badge badge--${slug}`;
}

/**
 * The types a project counts as when summarising the organizations behind it: its project types, plus
 * "DPI" when the Atlas places it in at least one DPI domain (`dpi_domains`, which is curated).
 */
export function supportTypesOf(
  project: Pick<Project, "project_type" | "project_types" | "dpi_domains">
): string[] {
  const types = projectTypesOf(project);
  return project.dpi_domains?.length && !types.includes("DPI") ? [...types, "DPI"] : types;
}

/**
 * How many of these projects have each type, a project counting once per type. DPG, DPI, OHS and AIC
 * come first; other types follow in the order they are met.
 */
export function typeCounts(
  projects: ReadonlyArray<Pick<Project, "project_type" | "project_types" | "dpi_domains">>
): TypeCount[] {
  const counts = new Map<string, number>();
  for (const project of projects) {
    for (const type of supportTypesOf(project)) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  const rank = (type: string) => {
    const index = SUPPORT_TYPE_ORDER.indexOf(type);
    return index === -1 ? SUPPORT_TYPE_ORDER.length : index;
  };
  return [...counts]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => rank(a.type) - rank(b.type));
}
