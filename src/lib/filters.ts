import type { AtlasDataset, Project } from "./schema";
import { projectTypesOf } from "./project-types";

type GovstackBlockFilter = Project["govstack_building_blocks"][number] | "all";
type LicenseModelFilter = Project["license_model"] | "all";

export interface FilterOptions {
  countries: string[];
  projectTypes: string[];
  governanceModels: string[];
  licenses: string[];
  govstackBlocks: string[];
  licenseModels: string[];
  maturities: string[];
}

export interface ProjectFilterState {
  query: string;
  country: string;
  projectType: string;
  governanceModel: string;
  license: string;
  govstackBlock: GovstackBlockFilter;
  licenseModel: LicenseModelFilter;
  maturity: string;
}

export const defaultFilterState: ProjectFilterState = {
  query: "",
  country: "all",
  projectType: "all",
  governanceModel: "all",
  license: "all",
  govstackBlock: "all",
  licenseModel: "all",
  maturity: "all"
};

export function applyProjectFilters(projects: Project[], state: ProjectFilterState): Project[] {
  const q = state.query.toLowerCase();
  return projects.filter((project) => {
    if (
      q &&
      !`${project.name} ${project.description} ${project.tags.join(" ")}`.toLowerCase().includes(q)
    ) {
      return false;
    }
    if (state.country !== "all" && !project.deployment_countries.includes(state.country)) {
      return false;
    }
    if (state.projectType !== "all" && !projectTypesOf(project).includes(state.projectType)) {
      return false;
    }
    if (state.governanceModel !== "all" && project.governance_model !== state.governanceModel) {
      return false;
    }
    if (state.license !== "all" && !project.licenses.includes(state.license)) {
      return false;
    }
    if (
      state.govstackBlock !== "all" &&
      !project.govstack_building_blocks.includes(state.govstackBlock)
    ) {
      return false;
    }
    if (state.licenseModel !== "all" && project.license_model !== state.licenseModel) {
      return false;
    }
    if (state.maturity !== "all" && project.maturity_level !== state.maturity) {
      return false;
    }
    return true;
  });
}

function unique(values: string[]): string[] {
  return ["all", ...Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b))];
}

export function deriveFilterOptions(dataset: AtlasDataset): FilterOptions {
  return {
    countries: unique(dataset.projects.flatMap((p) => p.deployment_countries)),
    projectTypes: unique(dataset.projects.flatMap((p) => projectTypesOf(p))),
    governanceModels: unique(dataset.projects.map((p) => p.governance_model)),
    licenses: unique(dataset.projects.flatMap((p) => p.licenses)),
    govstackBlocks: unique(dataset.projects.flatMap((p) => p.govstack_building_blocks)),
    licenseModels: unique(dataset.projects.map((p) => p.license_model)),
    maturities: unique(dataset.projects.map((p) => p.maturity_level))
  };
}
