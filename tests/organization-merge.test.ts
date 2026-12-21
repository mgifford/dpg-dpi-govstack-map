import { describe, expect, it } from "vitest";
import type { Organization } from "../src/lib/schema";
import { mergeOrganizationLists } from "../src/lib/organization-merge";
import { withCanonicalOrganizationCountries } from "../scripts/lib/normalize";

function org(overrides: Partial<Organization> & Pick<Organization, "id" | "name">): Organization {
  return {
    type: "nonprofit",
    website: "",
    country: "Unknown",
    city: "",
    coordinates: null,
    associated_projects: [],
    partnerships: [],
    funders: [],
    staff: [],
    github_org: "",
    linkedin: "",
    governance_role: "steward",
    aliases: [],
    external_ids: { wikidata: "", ror: "", lei: "", isni: "", opencorporates: "" },
    provenance: {},
    ...overrides
  } as Organization;
}

describe("mergeOrganizationLists", () => {
  it("merges a DPG owner variant into the curated Drupal record via alias", () => {
    const seed = [
      org({
        id: "drupal-association",
        name: "Drupal Association",
        aliases: ["Drupal Association, 501c3 and Dries Buytaert, Drupal Founder."],
        associated_projects: ["drupal"]
      })
    ];
    const incoming = [
      org({
        id: "drupal-association-501c3-and-dries-buytaert-drupal-founder",
        name: "Drupal Association, 501c3 and Dries Buytaert, Drupal Founder.",
        country: "Belgium",
        associated_projects: ["drupal"],
        provenance: {
          associated_projects: [
            {
              source: "DPG API",
              retrieved_at: "2026-12-08T00:00:00Z",
              confidence: 0.8,
              kind: "declared" as const,
              note: "generated"
            }
          ]
        }
      })
    ];
    const merged = mergeOrganizationLists(seed, incoming);
    expect(merged).toHaveLength(1);
    expect(merged[0].id).toBe("drupal-association");
    expect(merged[0].associated_projects).toEqual(["drupal"]);
    expect(merged[0].provenance.associated_projects).toHaveLength(1);
  });

  it("matches an explicit alias even when the incoming ID differs", () => {
    const seed = [
      org({ id: "openspp-association", name: "OpenSPP Association", aliases: ["OpenSPP"] })
    ];
    const incoming = [org({ id: "openspp", name: "OpenSPP", country: "Singapore" })];
    expect(mergeOrganizationLists(seed, incoming)[0].id).toBe("openspp-association");
  });

  it("does not merge Google Health into Google from a shared GitHub org alone", () => {
    const seed = [org({ id: "google", name: "Google", github_org: "google" })];
    const incoming = [org({ id: "google-health", name: "Google Health", github_org: "google" })];
    const merged = mergeOrganizationLists(seed, incoming);
    expect(merged.map((organization) => organization.id)).toEqual(["google", "google-health"]);
  });

  it("merges a matching official domain", () => {
    const seed = [
      org({
        id: "drupal-association",
        name: "Drupal Association",
        website: "https://www.drupal.org/association"
      })
    ];
    const incoming = [
      org({
        id: "drupal-association-2",
        name: "Drupal Association Inc",
        website: "https://drupal.org/association/"
      })
    ];
    expect(mergeOrganizationLists(seed, incoming)[0].id).toBe("drupal-association");
  });

  it("keeps the earlier record's country, so the monthly update normalises after merging", () => {
    // The previous snapshot is the merge base. Its "United States of America" survives a merge with
    // the normalised import; scripts/run-monthly-update.ts rewrites it once the lists are merged.
    const previous = [org({ id: "dimagi", name: "Dimagi", country: "United States of America" })];
    const incoming = [org({ id: "dimagi", name: "Dimagi", country: "United States" })];
    const merged = mergeOrganizationLists(previous, incoming);
    expect(merged[0].country).toBe("United States of America");
    expect(withCanonicalOrganizationCountries(merged).organizations[0].country).toBe(
      "United States"
    );
  });

  it("fills in a country recorded as Unknown from a later record", () => {
    const previous = [org({ id: "ohs-foundation", name: "OHS Foundation", country: "Unknown" })];
    const incoming = [org({ id: "ohs-foundation", name: "OHS Foundation", country: "Germany" })];
    expect(mergeOrganizationLists(previous, incoming)[0].country).toBe("Germany");
  });

  it("does not replace a known country with Unknown or an empty value", () => {
    const previous = [org({ id: "dimagi", name: "Dimagi", country: "United States" })];
    expect(
      mergeOrganizationLists(previous, [
        org({ id: "dimagi", name: "Dimagi", country: "Unknown" })
      ])[0].country
    ).toBe("United States");
    expect(
      mergeOrganizationLists(previous, [org({ id: "dimagi", name: "Dimagi", country: "" })])[0]
        .country
    ).toBe("United States");
  });

  it("keeps Unknown when no record knows the country", () => {
    const previous = [org({ id: "odc", name: "Open Digital Cooperative", country: "Unknown" })];
    const incoming = [org({ id: "odc", name: "Open Digital Cooperative", country: "" })];
    expect(mergeOrganizationLists(previous, incoming)[0].country).toBe("Unknown");
  });
});
