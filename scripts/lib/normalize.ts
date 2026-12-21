import { cleanCountryLabel, resolveCountry } from "../../src/lib/countries.js";

const countryMap: Record<string, string> = {
  usa: "United States",
  uk: "United Kingdom",
  tanzania: "Tanzania",
  india: "India"
};

/**
 * Light clean-up for a single free-text country, such as an organization's country. Declared
 * country coverage uses `normalizeCountryLabels`, which maps every label to a canonical name.
 */
export function normalizeCountry(value: string): string {
  const cleaned = value.trim();
  const key = cleaned.toLowerCase();
  return countryMap[key] ?? cleaned;
}

export interface CountryLabelChange {
  /** The label as the source wrote it. */
  label: string;
  /** What is listed for it: the canonical name, or the tidied label when it is not recognised. */
  country: string;
  /**
   * renamed: a recognised country written another way.
   * subdivision: an ISO 3166-2 subdivision, listed as the country that contains it.
   * unrecognised: not in src/lib/countries.ts; kept, tidied, so no coverage is lost.
   * repeated: the canonical name again.
   */
  reason: "renamed" | "subdivision" | "unrecognised" | "repeated";
  /** The ISO 3166-2 code, for a subdivision. */
  subdivision?: string;
  /** True when the country was already listed, so the label was dropped. */
  duplicate: boolean;
}

/**
 * Maps a declared country list to one canonical name per country (see src/lib/countries.ts):
 * removes stray quotes, resolves variants and subdivisions to an ISO 3166-1 entry, and drops
 * duplicates, keeping the source's order. Labels that are not recognised are kept, tidied, and
 * reported in `changes`.
 */
export function normalizeCountryLabels(labels: readonly string[]): {
  countries: string[];
  changes: CountryLabelChange[];
} {
  const countries: string[] = [];
  const changes: CountryLabelChange[] = [];
  const listed = new Set<string>();

  for (const label of labels) {
    const cleaned = cleanCountryLabel(label);
    if (!cleaned) continue;

    const resolved = resolveCountry(cleaned);
    const country = resolved?.name ?? cleaned;
    const identity = resolved ? `iso:${resolved.code}` : `label:${cleaned.toLowerCase()}`;
    const duplicate = listed.has(identity);
    const reason: CountryLabelChange["reason"] | null = !resolved
      ? "unrecognised"
      : resolved.subdivision
        ? "subdivision"
        : label !== country
          ? "renamed"
          : duplicate
            ? "repeated"
            : null;

    if (reason) {
      changes.push({
        label,
        country,
        reason,
        duplicate,
        ...(resolved?.subdivision ? { subdivision: resolved.subdivision.code } : {})
      });
    }
    if (duplicate) continue;
    listed.add(identity);
    countries.push(country);
  }

  return { countries, changes };
}

/**
 * Applies `normalizeCountryLabels` to each project's `deployment_countries` and changes nothing
 * else. A project whose list is already canonical is returned as it was.
 */
export function withCanonicalCountries<T extends { id: string; deployment_countries: string[] }>(
  projects: readonly T[]
): { projects: T[]; changes: Array<CountryLabelChange & { project: string }> } {
  const changes: Array<CountryLabelChange & { project: string }> = [];
  const normalized = projects.map((project) => {
    const result = normalizeCountryLabels(project.deployment_countries);
    if (result.changes.length === 0) return project;
    changes.push(...result.changes.map((change) => ({ ...change, project: project.id })));
    return { ...project, deployment_countries: result.countries };
  });
  return { projects: normalized, changes };
}

/**
 * Logs what `normalizeCountryLabels` did across projects: one line per subdivision and per
 * unrecognised label, then a summary.
 */
export function logCountryLabelChanges(
  prefix: string,
  changes: Array<CountryLabelChange & { project: string }>,
  logger: Pick<Console, "log" | "warn"> = console
): void {
  if (changes.length === 0) return;

  for (const change of changes) {
    if (change.reason === "subdivision") {
      logger.log(
        `${prefix} ${change.project}: "${change.label}" is a subdivision (${change.subdivision}); ` +
          `listed as ${change.country}${change.duplicate ? ", which was already listed" : ""}.`
      );
    } else if (change.reason === "unrecognised") {
      logger.warn(
        `${prefix} ${change.project}: country label "${change.label}" is not recognised; kept as ` +
          `"${change.country}". Add it to src/lib/countries.ts.`
      );
    }
  }

  const count = (reason: CountryLabelChange["reason"]) =>
    changes.filter((change) => change.reason === reason).length;
  logger.log(
    `${prefix} Country labels: ${count("renamed")} renamed to a canonical name, ` +
      `${count("subdivision")} subdivisions listed as their country, ` +
      `${changes.filter((change) => change.duplicate).length} duplicates dropped, ` +
      `${count("unrecognised")} not recognised.`
  );
}

export function normalizeLicense(value: string): string {
  const cleaned = value.trim().toUpperCase();
  if (cleaned === "APACHE 2" || cleaned === "APACHE-2" || cleaned === "APACHE 2.0") {
    return "Apache-2.0";
  }
  if (cleaned === "GPL3") {
    return "GPL-3.0";
  }
  if (cleaned === "MIT LICENSE") {
    return "MIT";
  }
  return value.trim();
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}
