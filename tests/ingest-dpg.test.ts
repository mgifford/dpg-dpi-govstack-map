import { describe, expect, it } from "vitest";
import {
  buildDpgOrganizations,
  dpgOwnerIdentity,
  mapDpgItem,
  type DpgApiItem
} from "../scripts/ingest-dpg";

describe("DPG owner normalization", () => {
  it("uses the reviewed name for a known GitHub owner", () => {
    expect(
      dpgOwnerIdentity({
        ownerName:
          "Accountable Entity: The intellectual property and copyright of the software code and content are owned by the original core creators.",
        sourceURL: "https://github.com/fireform-core/fireform"
      })
    ).toEqual({ id: "fireform-core", name: "FireForm" });
  });

  it("keeps a normal owner name", () => {
    expect(
      dpgOwnerIdentity({
        ownerName: "Drupal Association",
        sourceURL: "https://github.com/drupal/drupal"
      })
    ).toEqual({ id: "drupal-association", name: "Drupal Association" });
  });

  it("does not invent an organization from a licence paragraph without a repository owner", () => {
    expect(
      dpgOwnerIdentity({
        ownerName:
          "Accountable Entity: The intellectual property and copyright of the software code and content are owned by the original core creators."
      })
    ).toBeNull();
  });
});

describe("DPG deployment countries", () => {
  // The registry's own labels, as the API sent them on 2026-12-21 (community-health-toolkit has
  // "Côte d"; nextcloud has the quoted Eswatini label and Scotland next to the United Kingdom).
  const item: DpgApiItem = {
    name: "Fixture Toolkit",
    slug: "fixture-toolkit",
    deploymentCountries: [
      "Kenya",
      "Côte d",
      '"Eswatini (fmr. "Swaziland")"',
      'Eswatini (fmr. "Swaziland")',
      "Myanmar (formerly Burma)",
      "Myanmar [Burma]",
      "Democratic Republic of the Congo [DRC]",
      "Democratic Republic of the Congo",
      "Czechia (Czech Republic)",
      "United Kingdom",
      "Scotland"
    ]
  };

  it("writes one canonical name per country", () => {
    expect(mapDpgItem(item).deployment_countries).toEqual([
      "Kenya",
      "Côte d'Ivoire",
      "Eswatini",
      "Myanmar",
      "Democratic Republic of the Congo",
      "Czechia",
      "United Kingdom"
    ]);
  });

  it("reports each change against the project for the ingest log", () => {
    const changes: Parameters<typeof mapDpgItem>[1] = [];
    mapDpgItem(item, changes);

    expect(new Set(changes.map((change) => change.project))).toEqual(new Set(["fixture-toolkit"]));
    expect(changes.find((change) => change.label === "Scotland")).toMatchObject({
      country: "United Kingdom",
      reason: "subdivision",
      subdivision: "GB-SCT",
      duplicate: true
    });
    expect(changes.filter((change) => change.duplicate)).toHaveLength(4);
  });

  it("leaves an empty list empty, with no provenance for it", () => {
    const project = mapDpgItem({ ...item, deploymentCountries: [] });
    expect(project.deployment_countries).toEqual([]);
    expect(project.provenance.deployment_countries).toEqual([]);
  });
});

describe("DPG organization country", () => {
  function organizationCountry(originCountry: string | undefined): string {
    const item: DpgApiItem = {
      name: "Fixture Server",
      slug: "fixture-server",
      ownerName: "Fixture Owner",
      originCountry
    };
    const [organization] = buildDpgOrganizations([item], [mapDpgItem(item)]);
    return organization.country;
  }

  it("records the owner's originCountry as its canonical name", () => {
    // The registry sends "Czech Republic" for SUSE's owner record.
    expect(organizationCountry("Czech Republic")).toBe("Czechia");
    expect(organizationCountry("United States of America")).toBe("United States of America");
    expect(organizationCountry("Kosovo")).toBe("Kosovo");
  });

  it("records Unknown when the registry gives no originCountry", () => {
    expect(organizationCountry(undefined)).toBe("Unknown");
  });
});
