import { describe, it, expect } from "vitest";
import {
  projectTypeBadgeClass,
  projectTypeLabel,
  projectTypeOptionLabel,
  projectTypesOf,
  supportTypesOf,
  typeCounts
} from "../src/lib/project-types";

describe("project type helpers", () => {
  it("lists the primary type first, then flags, without repeats", () => {
    expect(projectTypesOf({ project_type: "DPG", project_types: ["DPG", "OHS", "AIC"] })).toEqual([
      "DPG",
      "OHS",
      "AIC"
    ]);
    expect(projectTypesOf({ project_type: "GovTech", project_types: [] })).toEqual(["GovTech"]);
  });

  it("expands the abbreviations it knows", () => {
    expect(projectTypeLabel("OHS")).toBe("Open Health Stack");
    expect(projectTypeLabel("AIC")).toBe("AI Commons");
    expect(projectTypeLabel("GovTech")).toBe("");
    expect(projectTypeOptionLabel("AIC")).toBe("AIC — AI Commons");
    expect(projectTypeOptionLabel("Civic Tech")).toBe("Civic Tech");
  });

  it("makes one badge class per type, even with spaces", () => {
    expect(projectTypeBadgeClass("OHS")).toBe("badge badge--ohs");
    expect(projectTypeBadgeClass("Government OSS")).toBe("badge badge--government-oss");
  });

  it("counts a project as DPI when the Atlas places it in a DPI domain", () => {
    expect(
      supportTypesOf({ project_type: "DPG", project_types: ["DPG"], dpi_domains: ["health"] })
    ).toEqual(["DPG", "DPI"]);
    expect(
      supportTypesOf({ project_type: "DPG", project_types: ["DPG"], dpi_domains: [] })
    ).toEqual(["DPG"]);
  });

  it("counts types across projects, DPG, DPI, OHS and AIC first", () => {
    const counts = typeCounts([
      { project_type: "Government OSS", project_types: ["Government OSS"], dpi_domains: [] },
      { project_type: "OHS", project_types: ["OHS", "AIC"], dpi_domains: [] },
      { project_type: "DPG", project_types: ["DPG", "OHS"], dpi_domains: ["health"] },
      { project_type: "DPG", project_types: ["DPG"], dpi_domains: [] }
    ]);
    expect(counts).toEqual([
      { type: "DPG", count: 2 },
      { type: "DPI", count: 1 },
      { type: "OHS", count: 2 },
      { type: "AIC", count: 1 },
      { type: "Government OSS", count: 1 }
    ]);
    expect(typeCounts([])).toEqual([]);
  });
});
