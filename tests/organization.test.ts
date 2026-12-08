import { describe, expect, it } from "vitest";
import {
  normalizeOrganizationName,
  organizationDomain,
  organizationIdentityKeys,
  organizationNameSimilarity
} from "../src/lib/organization";

describe("organization identity helpers", () => {
  it("normalizes legal suffixes and punctuation", () => {
    expect(
      normalizeOrganizationName("Drupal Association, 501c3 and Dries Buytaert, Drupal Founder.")
    ).toBe("drupal dries buytaert drupal founder");
    expect(normalizeOrganizationName("The Linux Foundation")).toBe("linux");
    expect(normalizeOrganizationName("Ushahidi Inc.")).toBe("ushahidi");
  });

  it("normalizes website domains", () => {
    expect(organizationDomain("https://www.drupal.org/association")).toBe("drupal.org");
    expect(organizationDomain("http://drupal.org/")).toBe("drupal.org");
    expect(organizationDomain("")).toBe("");
  });

  it("calculates name similarity without treating a shared GitHub org as identity", () => {
    expect(organizationNameSimilarity("OpenSPP Association", "OpenSPP")).toBeGreaterThan(0.5);
    expect(organizationNameSimilarity("Google", "Google Health")).toBeGreaterThan(0);
    expect(
      organizationIdentityKeys({
        name: "Google Health",
        website: "https://health.google",
        githubOrg: "google"
      })
    ).toContain("github:google");
  });

  it("orders stronger identity keys before supporting signals", () => {
    expect(
      organizationIdentityKeys({
        name: "Drupal Association",
        website: "https://www.drupal.org/association",
        githubOrg: "drupal",
        linkedin: "https://www.linkedin.com/company/drupal-association/",
        aliases: ["Drupal Association, 501c3 and Dries Buytaert, Drupal Founder."]
      }).slice(0, 3)
    ).toEqual(["domain:drupal.org", "name:drupal", "name:drupal dries buytaert drupal founder"]);
  });
});
