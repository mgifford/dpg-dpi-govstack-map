import { describe, it, expect, vi } from "vitest";
import {
  logCountryLabelChanges,
  logOrganizationCountryChanges,
  normalizeCountry,
  normalizeCountryLabels,
  normalizeLicense,
  slugify,
  withCanonicalCountries,
  withCanonicalOrganizationCountries
} from "../scripts/lib/normalize";

// An organization's country: one value, where the organization is based.
describe("normalizeCountry", () => {
  it("gives the canonical name used in deployment_countries", () => {
    expect(normalizeCountry("usa")).toBe("United States");
    expect(normalizeCountry("USA")).toBe("United States");
    expect(normalizeCountry("uk")).toBe("United Kingdom");
    expect(normalizeCountry("india")).toBe("India");
  });

  it("maps the variants organizations had on 2026-12-21", () => {
    // 63 organizations, from the DPG Registry's originCountry.
    expect(normalizeCountry("United States of America")).toBe("United States");
    // suse-llc, from the DPG Registry's originCountry.
    expect(normalizeCountry("Czech Republic")).toBe("Czechia");
  });

  it("keeps canonical names as they are", () => {
    for (const country of ["United States", "Czechia", "Kosovo", "Kenya"]) {
      expect(normalizeCountry(country)).toBe(country);
    }
  });

  it("records a subdivision as its country", () => {
    expect(normalizeCountry("Scotland")).toBe("United Kingdom");
  });

  it("keeps International and Unknown, in one spelling", () => {
    expect(normalizeCountry("International")).toBe("International");
    expect(normalizeCountry("Unknown")).toBe("Unknown");
    expect(normalizeCountry(" unknown ")).toBe("Unknown");
    expect(normalizeCountry("INTERNATIONAL")).toBe("International");
  });

  it("keeps an unrecognised value, tidied, and an empty value empty", () => {
    expect(normalizeCountry("Ruritania")).toBe("Ruritania");
    expect(normalizeCountry('  "Ruritania" ')).toBe("Ruritania");
    expect(normalizeCountry("")).toBe("");
    expect(normalizeCountry("  ")).toBe("");
  });
});

describe("withCanonicalOrganizationCountries", () => {
  it("changes only country, and only where it changes", () => {
    const canonicalOrg = { id: "a", name: "A", country: "Kenya" };
    const registryOrg = {
      id: "registry-owner",
      name: "Registry Owner",
      country: "United States of America"
    };
    const internationalOrg = { id: "w3c", name: "W3C", country: "International" };
    const { organizations, changes } = withCanonicalOrganizationCountries([
      canonicalOrg,
      registryOrg,
      internationalOrg
    ]);

    expect(organizations[0]).toBe(canonicalOrg);
    expect(organizations[1]).toEqual({
      id: "registry-owner",
      name: "Registry Owner",
      country: "United States"
    });
    expect(organizations[2]).toBe(internationalOrg);
    expect(registryOrg.country).toBe("United States of America");
    expect(changes).toEqual([
      {
        organization: "registry-owner",
        label: "United States of America",
        country: "United States",
        reason: "renamed"
      }
    ]);
  });

  it("reports subdivisions and unrecognised values, even when nothing changes", () => {
    const { changes } = withCanonicalOrganizationCountries([
      { id: "scottish-org", country: "Scotland" },
      { id: "ruritanian-org", country: "Ruritania" },
      { id: "unknown-org", country: "unknown" }
    ]);
    expect(changes).toEqual([
      {
        organization: "scottish-org",
        label: "Scotland",
        country: "United Kingdom",
        reason: "subdivision",
        subdivision: "GB-SCT"
      },
      {
        organization: "ruritanian-org",
        label: "Ruritania",
        country: "Ruritania",
        reason: "unrecognised"
      },
      { organization: "unknown-org", label: "unknown", country: "Unknown", reason: "renamed" }
    ]);
  });
});

describe("logOrganizationCountryChanges", () => {
  it("logs each subdivision and unrecognised value, then a summary", () => {
    const logger = { log: vi.fn(), warn: vi.fn() };
    const { changes } = withCanonicalOrganizationCountries([
      { id: "registry-owner", country: "United States of America" },
      { id: "scottish-org", country: "Scotland" },
      { id: "ruritanian-org", country: "Ruritania" }
    ]);
    logOrganizationCountryChanges("[test]", changes, logger);

    expect(logger.log.mock.calls.map(([line]) => line)).toEqual([
      '[test] scottish-org: country "Scotland" is a subdivision (GB-SCT); recorded as United Kingdom.',
      "[test] Organization countries: 1 renamed to a canonical name, 1 subdivisions recorded as their country, 1 not recognised."
    ]);
    expect(logger.warn.mock.calls.map(([line]) => line)).toEqual([
      '[test] ruritanian-org: country "Ruritania" is not recognised; kept as "Ruritania". Add it to src/lib/countries.ts.'
    ]);
  });

  it("logs nothing when nothing changed", () => {
    const logger = { log: vi.fn(), warn: vi.fn() };
    logOrganizationCountryChanges("[test]", [], logger);
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

// Each variant below was in data/processed/atlas.json on 2026-12-21, as the DPG Registry API sent it.
describe("normalizeCountryLabels", () => {
  const canonical = (labels: string[]) => normalizeCountryLabels(labels).countries;

  it("removes the stray quotes around the registry's Eswatini label", () => {
    expect(canonical(['"Eswatini (fmr. "Swaziland")"'])).toEqual(["Eswatini"]);
    expect(normalizeCountryLabels(['"Eswatini (fmr. "Swaziland")"']).changes).toEqual([
      {
        label: '"Eswatini (fmr. "Swaziland")"',
        country: "Eswatini",
        reason: "renamed",
        duplicate: false
      }
    ]);
  });

  it("maps every Eswatini spelling to one name", () => {
    expect(canonical(['Eswatini (fmr. "Swaziland")'])).toEqual(["Eswatini"]);
    expect(canonical(["Swaziland"])).toEqual(["Eswatini"]);
    expect(
      canonical(['"Eswatini (fmr. "Swaziland")"', 'Eswatini (fmr. "Swaziland")', "Swaziland"])
    ).toEqual(["Eswatini"]);
  });

  it("repairs the Côte d'Ivoire label truncated at its apostrophe", () => {
    expect(canonical(["Côte d"])).toEqual(["Côte d'Ivoire"]);
    expect(canonical(["Côte d'Ivoire"])).toEqual(["Côte d'Ivoire"]);
    expect(canonical(["Côte d", "Côte d'Ivoire"])).toEqual(["Côte d'Ivoire"]);
    expect(normalizeCountryLabels(["Côte d'Ivoire"]).changes).toEqual([]);
  });

  it("matches Côte d'Ivoire without the accent or with a typographic apostrophe", () => {
    expect(canonical(["Cote d'Ivoire"])).toEqual(["Côte d'Ivoire"]);
    expect(canonical(["Côte d’Ivoire"])).toEqual(["Côte d'Ivoire"]);
    expect(canonical(["Ivory Coast"])).toEqual(["Côte d'Ivoire"]);
  });

  it("drops Myanmar's former name", () => {
    expect(canonical(["Myanmar (formerly Burma)"])).toEqual(["Myanmar"]);
    expect(canonical(["Myanmar [Burma]"])).toEqual(["Myanmar"]);
    expect(canonical(["Myanmar (formerly Burma)", "Myanmar [Burma]"])).toEqual(["Myanmar"]);
  });

  it("drops the [DRC] suffix and keeps the two Congos apart", () => {
    expect(canonical(["Democratic Republic of the Congo [DRC]"])).toEqual([
      "Democratic Republic of the Congo"
    ]);
    expect(
      canonical(["Democratic Republic of the Congo", "Democratic Republic of the Congo [DRC]"])
    ).toEqual(["Democratic Republic of the Congo"]);
    expect(canonical(["Congo (Congo-Brazzaville)"])).toEqual(["Republic of the Congo"]);
    expect(
      canonical(["Democratic Republic of the Congo [DRC]", "Congo (Congo-Brazzaville)"])
    ).toEqual(["Democratic Republic of the Congo", "Republic of the Congo"]);
  });

  it("names Czechia once", () => {
    expect(canonical(["Czechia (Czech Republic)"])).toEqual(["Czechia"]);
    expect(canonical(["Czech Republic"])).toEqual(["Czechia"]);
    expect(canonical(["Czech Republic", "Czechia (Czech Republic)"])).toEqual(["Czechia"]);
  });

  it("lists Scotland as the United Kingdom and records the subdivision", () => {
    expect(normalizeCountryLabels(["Scotland"])).toEqual({
      countries: ["United Kingdom"],
      changes: [
        {
          label: "Scotland",
          country: "United Kingdom",
          reason: "subdivision",
          subdivision: "GB-SCT",
          duplicate: false
        }
      ]
    });
  });

  it("does not list the United Kingdom twice when Scotland is also listed", () => {
    const result = normalizeCountryLabels(["United Kingdom", "Scotland", "Kenya"]);
    expect(result.countries).toEqual(["United Kingdom", "Kenya"]);
    expect(result.changes).toEqual([
      {
        label: "Scotland",
        country: "United Kingdom",
        reason: "subdivision",
        subdivision: "GB-SCT",
        duplicate: true
      }
    ]);
  });

  it("maps the other spellings found in the dataset", () => {
    expect(canonical(["Palestine State"])).toEqual(["Palestine"]);
    expect(canonical(["United States of America"])).toEqual(["United States"]);
    expect(canonical(["USA", "United States of America"])).toEqual(["United States"]);
  });

  it("leaves canonical lists unchanged and keeps their order", () => {
    const labels = ["Kenya", "Hong Kong", "Kosovo", "Taiwan", "Greenland", "Holy See"];
    expect(normalizeCountryLabels(labels)).toEqual({ countries: labels, changes: [] });
  });

  it("drops repeated and empty labels", () => {
    const result = normalizeCountryLabels(["Kenya", " ", "", "Kenya", "  Uganda "]);
    expect(result.countries).toEqual(["Kenya", "Uganda"]);
    expect(result.changes.map((change) => change.reason)).toEqual(["repeated", "renamed"]);
  });

  it("keeps an unrecognised label, tidied, and reports it", () => {
    const result = normalizeCountryLabels(['"Ruritania"', "Kenya", "Ruritania"]);
    expect(result.countries).toEqual(["Ruritania", "Kenya"]);
    expect(result.changes).toEqual([
      { label: '"Ruritania"', country: "Ruritania", reason: "unrecognised", duplicate: false },
      { label: "Ruritania", country: "Ruritania", reason: "unrecognised", duplicate: true }
    ]);
  });
});

describe("withCanonicalCountries", () => {
  it("changes only deployment_countries, and only where a label changes", () => {
    const canonicalProject = { id: "a", name: "A", deployment_countries: ["Kenya"] };
    const variantProject = {
      id: "b",
      name: "B",
      deployment_countries: ["Scotland", "United Kingdom", "Côte d"]
    };
    const { projects, changes } = withCanonicalCountries([canonicalProject, variantProject]);

    expect(projects[0]).toBe(canonicalProject);
    expect(projects[1]).toEqual({
      id: "b",
      name: "B",
      deployment_countries: ["United Kingdom", "Côte d'Ivoire"]
    });
    expect(variantProject.deployment_countries).toEqual(["Scotland", "United Kingdom", "Côte d"]);
    expect(changes.map((change) => [change.project, change.label, change.reason])).toEqual([
      ["b", "Scotland", "subdivision"],
      ["b", "United Kingdom", "repeated"],
      ["b", "Côte d", "renamed"]
    ]);
  });
});

describe("logCountryLabelChanges", () => {
  it("logs each subdivision and unrecognised label, then a summary", () => {
    const logger = { log: vi.fn(), warn: vi.fn() };
    const { changes } = withCanonicalCountries([
      { id: "nextcloud", deployment_countries: ["United Kingdom", "Scotland", "Myanmar [Burma]"] },
      { id: "other", deployment_countries: ["Ruritania"] }
    ]);
    logCountryLabelChanges("[test]", changes, logger);

    expect(logger.log.mock.calls.map(([line]) => line)).toEqual([
      '[test] nextcloud: "Scotland" is a subdivision (GB-SCT); listed as United Kingdom, which was already listed.',
      "[test] Country labels: 1 renamed to a canonical name, 1 subdivisions listed as their country, 1 duplicates dropped, 1 not recognised."
    ]);
    expect(logger.warn.mock.calls.map(([line]) => line)).toEqual([
      '[test] other: country label "Ruritania" is not recognised; kept as "Ruritania". Add it to src/lib/countries.ts.'
    ]);
  });

  it("logs nothing when nothing changed", () => {
    const logger = { log: vi.fn(), warn: vi.fn() };
    logCountryLabelChanges("[test]", [], logger);
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

describe("normalizeLicense", () => {
  it("normalises Apache variants", () => {
    expect(normalizeLicense("Apache 2")).toBe("Apache-2.0");
    expect(normalizeLicense("APACHE 2.0")).toBe("Apache-2.0");
    expect(normalizeLicense("apache-2")).toBe("Apache-2.0");
  });

  it("normalises GPL variants", () => {
    expect(normalizeLicense("GPL3")).toBe("GPL-3.0");
  });

  it("normalises MIT variant", () => {
    expect(normalizeLicense("MIT License")).toBe("MIT");
  });

  it("preserves already-standard identifiers", () => {
    expect(normalizeLicense("Apache-2.0")).toBe("Apache-2.0");
    expect(normalizeLicense("MIT")).toBe("MIT");
    expect(normalizeLicense("AGPL-3.0")).toBe("AGPL-3.0");
  });
});

describe("slugify", () => {
  it("lowercases and replaces spaces with dashes", () => {
    expect(slugify("Open Knowledge Foundation")).toBe("open-knowledge-foundation");
  });

  it("replaces special characters", () => {
    expect(slugify("X-Road (v7)")).toBe("x-road-v7");
  });

  it("strips leading and trailing dashes", () => {
    expect(slugify("  MOSIP  ")).toBe("mosip");
  });

  it("handles already-slugified strings", () => {
    expect(slugify("dhis2")).toBe("dhis2");
  });

  it("handles empty string", () => {
    expect(slugify("")).toBe("");
  });
});
