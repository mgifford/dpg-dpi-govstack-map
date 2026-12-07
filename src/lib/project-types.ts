import type { Project } from "./schema";

/**
 * Expansions for project type flags shown as abbreviations. A flag lives in `project_types`;
 * `project_type` is the primary one. A registered DPG that is also Open Health Stack software
 * has project_type "DPG" and project_types ["DPG", "OHS"].
 */
export const PROJECT_TYPE_LABELS: Readonly<Record<string, string>> = {
  DPG: "Digital Public Good",
  OHS: "Open Health Stack",
  AIC: "AI Commons"
};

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
