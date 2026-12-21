import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import YAML from "yaml";
import {
  canonicalCountries,
  cleanCountryLabel,
  isCanonicalCountryName,
  resolveCountry
} from "../src/lib/countries";

describe("country table", () => {
  const countries = canonicalCountries();

  it("has every ISO 3166-1 alpha-2 code once, plus XK for Kosovo", () => {
    // 249 officially assigned ISO 3166-1 codes, plus the user-assigned XK.
    expect(countries).toHaveLength(250);
    expect(new Set(countries.map((country) => country.code)).size).toBe(250);
    for (const country of countries) expect(country.code).toMatch(/^[A-Z]{2}$/);
  });

  it("gives each country a distinct name that resolves to its own code", () => {
    expect(new Set(countries.map((country) => country.name)).size).toBe(countries.length);
    for (const country of countries) {
      expect(resolveCountry(country.name)).toEqual(country);
      expect(isCanonicalCountryName(country.name)).toBe(true);
    }
  });

  it("does not treat a bare two-letter code as a country", () => {
    expect(resolveCountry("IN")).toBeNull();
    expect(resolveCountry("NO")).toBeNull();
    // Only these well-known abbreviations are listed as aliases.
    expect(resolveCountry("USA")?.code).toBe("US");
    expect(resolveCountry("UK")?.code).toBe("GB");
  });
});

describe("resolveCountry", () => {
  it.each([
    ['"Eswatini (fmr. "Swaziland")"', "SZ", "Eswatini"],
    ['Eswatini (fmr. "Swaziland")', "SZ", "Eswatini"],
    ["Swaziland", "SZ", "Eswatini"],
    ["Côte d", "CI", "Côte d'Ivoire"],
    ["Côte d'Ivoire", "CI", "Côte d'Ivoire"],
    ["Myanmar (formerly Burma)", "MM", "Myanmar"],
    ["Myanmar [Burma]", "MM", "Myanmar"],
    ["Democratic Republic of the Congo", "CD", "Democratic Republic of the Congo"],
    ["Democratic Republic of the Congo [DRC]", "CD", "Democratic Republic of the Congo"],
    ["Congo (Congo-Brazzaville)", "CG", "Republic of the Congo"],
    ["Czechia (Czech Republic)", "CZ", "Czechia"],
    ["Czech Republic", "CZ", "Czechia"],
    ["Palestine State", "PS", "Palestine"],
    ["United States of America", "US", "United States"]
  ])("resolves %j to %s (%s)", (label, code, name) => {
    expect(resolveCountry(label)).toEqual({ code, name });
  });

  it("resolves Scotland to the United Kingdom and names the subdivision", () => {
    expect(resolveCountry("Scotland")).toEqual({
      code: "GB",
      name: "United Kingdom",
      subdivision: { code: "GB-SCT", name: "Scotland" }
    });
    expect(isCanonicalCountryName("Scotland")).toBe(false);
  });

  it("ignores case, accents, '&', 'St.' and a leading 'The'", () => {
    expect(resolveCountry("sao tomé & príncipe")?.code).toBe("ST");
    expect(resolveCountry("St. Kitts & Nevis")?.code).toBe("KN");
    expect(resolveCountry("The Gambia")?.code).toBe("GM");
    expect(resolveCountry("CURACAO")?.code).toBe("CW");
  });

  it("returns null for labels that are not countries", () => {
    expect(resolveCountry("Ruritania")).toBeNull();
    expect(resolveCountry("Global")).toBeNull();
    expect(resolveCountry("")).toBeNull();
    expect(resolveCountry('""')).toBeNull();
  });
});

describe("cleanCountryLabel", () => {
  it("removes quotes wrapped around the whole label and keeps inner quotes", () => {
    expect(cleanCountryLabel('"Eswatini (fmr. "Swaziland")"')).toBe('Eswatini (fmr. "Swaziland")');
    expect(cleanCountryLabel('Eswatini (fmr. "Swaziland")')).toBe('Eswatini (fmr. "Swaziland")');
    expect(cleanCountryLabel('"Kenya"')).toBe("Kenya");
    expect(cleanCountryLabel("“Kenya”")).toBe("Kenya");
  });

  it("removes a quote at one end only when it has no partner", () => {
    expect(cleanCountryLabel('"Kenya')).toBe("Kenya");
    expect(cleanCountryLabel('Kenya"')).toBe("Kenya");
    expect(cleanCountryLabel('Eswatini (fmr. "Swaziland")"')).toBe('Eswatini (fmr. "Swaziland")');
  });

  it("trims and collapses whitespace", () => {
    expect(cleanCountryLabel("  Sierra   Leone ")).toBe("Sierra Leone");
    expect(cleanCountryLabel(" ")).toBe("");
  });
});

describe("curated deployment records", () => {
  it("name each country by its canonical name", () => {
    // npm run validate:data enforces the same rule on the processed dataset.
    const records = YAML.parse(
      readFileSync(path.resolve("data/manual/deployments.yml"), "utf8")
    ) as Array<{ project: string; country: string }>;
    expect(records.length).toBeGreaterThan(0);
    const notCanonical = records
      .filter((record) => !isCanonicalCountryName(record.country))
      .map((record) => `${record.project}: ${record.country}`);
    expect(notCanonical).toEqual([]);
  });
});
