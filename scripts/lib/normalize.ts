import { cleanCountryLabel, resolveCountry } from "../../src/lib/countries.js";

/**
 * Values an organization's `country` holds that are not a country: an international body, or no
 * country recorded. They are kept, in this spelling.
 */
export const ORGANIZATION_COUNTRY_PLACEHOLDERS = ["International", "Unknown"] as const;

export interface OrganizationCountryChange {
  /** The organization's id. */
  organization: string;
  /** The value as the source or the previous snapshot had it. */
  label: string;
  /** What is recorded instead: the canonical name, or the tidied value when not recognised. */
  country: string;
  /**
   * renamed: a recognised country or placeholder written another way.
   * subdivision: an ISO 3166-2 subdivision, recorded as the country that contains it.
   * unrecognised: neither a country in src/lib/countries.ts nor a placeholder; kept, tidied.
   */
  reason: "renamed" | "subdivision" | "unrecognised";
  /** The ISO 3166-2 code, for a subdivision. */
  subdivision?: string;
}

function resolveOrganizationCountry(value: string): Pick<
  OrganizationCountryChange,
  "country" | "subdivision"
> & {
  reason: OrganizationCountryChange["reason"] | null;
} {
  const cleaned = cleanCountryLabel(value);
  if (!cleaned) return { country: "", reason: null };

  const placeholder = ORGANIZATION_COUNTRY_PLACEHOLDERS.find(
    (candidate) => candidate.toLowerCase() === cleaned.toLowerCase()
  );
  if (placeholder)
    return { country: placeholder, reason: placeholder === value ? null : "renamed" };

  const resolved = resolveCountry(cleaned);
  if (!resolved) return { country: cleaned, reason: "unrecognised" };
  if (resolved.subdivision) {
    return {
      country: resolved.name,
      reason: "subdivision",
      subdivision: resolved.subdivision.code
    };
  }
  return { country: resolved.name, reason: resolved.name === value ? null : "renamed" };
}

/**
 * Where an organization is based, as the canonical country name (see src/lib/countries.ts), so it
 * matches `deployment_countries`. A subdivision such as Scotland gives its country. "International"
 * and "Unknown" are kept. A value that is not recognised is kept, tidied; an empty value stays
 * empty.
 */
export function normalizeCountry(value: string): string {
  return resolveOrganizationCountry(value).country;
}

/**
 * Applies `normalizeCountry` to each organization's `country` and changes nothing else. An
 * organization whose country is already canonical is returned as it was. Unrecognised values are
 * reported every time, whether or not they changed.
 */
export function withCanonicalOrganizationCountries<T extends { id: string; country: string }>(
  organizations: readonly T[]
): { organizations: T[]; changes: OrganizationCountryChange[] } {
  const changes: OrganizationCountryChange[] = [];
  const normalized = organizations.map((organization) => {
    const { reason, ...result } = resolveOrganizationCountry(organization.country);
    if (reason) {
      changes.push({
        organization: organization.id,
        label: organization.country,
        reason,
        ...result
      });
    }
    return result.country === organization.country
      ? organization
      : { ...organization, country: result.country };
  });
  return { organizations: normalized, changes };
}

/**
 * Logs what `withCanonicalOrganizationCountries` did: one line per subdivision and per unrecognised
 * value, then a summary.
 */
export function logOrganizationCountryChanges(
  prefix: string,
  changes: OrganizationCountryChange[],
  logger: Pick<Console, "log" | "warn"> = console
): void {
  if (changes.length === 0) return;

  for (const change of changes) {
    if (change.reason === "subdivision") {
      logger.log(
        `${prefix} ${change.organization}: country "${change.label}" is a subdivision ` +
          `(${change.subdivision}); recorded as ${change.country}.`
      );
    } else if (change.reason === "unrecognised") {
      logger.warn(
        `${prefix} ${change.organization}: country "${change.label}" is not recognised; kept as ` +
          `"${change.country}". Add it to src/lib/countries.ts.`
      );
    }
  }

  const count = (reason: OrganizationCountryChange["reason"]) =>
    changes.filter((change) => change.reason === reason).length;
  logger.log(
    `${prefix} Organization countries: ${count("renamed")} renamed to a canonical name, ` +
      `${count("subdivision")} subdivisions recorded as their country, ` +
      `${count("unrecognised")} not recognised.`
  );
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
