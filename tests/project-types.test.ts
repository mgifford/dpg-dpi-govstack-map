import { describe, it, expect } from "vitest";
import {
  projectTypeBadgeClass,
  projectTypeLabel,
  projectTypeOptionLabel,
  projectTypesOf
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
});
