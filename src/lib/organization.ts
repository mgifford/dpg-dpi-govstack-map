/**
 * Organization identity helpers.
 *
 * A normalized name, website domain or GitHub organization is evidence for review, not proof that
 * two records describe the same legal entity. Shared GitHub organizations (for example a university
 * and a research centre) and parent/subsidiary names produce false positives.
 */

export const LEGAL_SUFFIXES = new Set([
  "the",
  "of",
  "for",
  "and",
  "inc",
  "incorporated",
  "llc",
  "ltd",
  "limited",
  "corp",
  "corporation",
  "company",
  "co",
  "sa",
  "nv",
  "pvt",
  "private",
  "nonprofit",
  "non",
  "profit",
  "501c3",
  "association",
  "foundation"
]);

export function normalizeOrganizationName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((word) => word && !LEGAL_SUFFIXES.has(word))
    .join(" ")
    .trim();
}

export function organizationNameTokens(name: string): Set<string> {
  return new Set(normalizeOrganizationName(name).split(" ").filter(Boolean));
}

export function organizationNameSimilarity(left: string, right: string): number {
  const a = organizationNameTokens(left);
  const b = organizationNameTokens(right);
  if (a.size === 0 || b.size === 0) return 0;
  const shared = [...a].filter((token) => b.has(token)).length;
  return shared / new Set([...a, ...b]).size;
}

export function organizationDomain(website: string | undefined): string {
  if (!website) return "";
  try {
    return new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

/**
 * Candidate identity keys, strongest first. External identifiers are not collected yet, but the
 * order documents what should take precedence once they are: a registry id, then an official
 * domain, then a normalized legal name. GitHub and LinkedIn are supporting signals only.
 */
export function organizationIdentityKeys(input: {
  name: string;
  website?: string;
  githubOrg?: string;
  linkedin?: string;
  aliases?: string[];
}): string[] {
  const keys: string[] = [];
  const domain = organizationDomain(input.website);
  if (domain) keys.push(`domain:${domain}`);
  const names = [input.name, ...(input.aliases ?? [])];
  for (const name of names) {
    const normalized = normalizeOrganizationName(name);
    if (normalized) keys.push(`name:${normalized}`);
  }
  if (input.githubOrg) keys.push(`github:${input.githubOrg.toLowerCase()}`);
  if (input.linkedin) {
    keys.push(`linkedin:${input.linkedin.trim().toLowerCase().replace(/\/$/, "")}`);
  }
  return Array.from(new Set(keys));
}

/** Normalized names for the display name and all aliases. */
export function organizationNameKeys(input: { name: string; aliases?: string[] }): Set<string> {
  return new Set(
    [input.name, ...(input.aliases ?? [])]
      .map((name) => normalizeOrganizationName(name))
      .filter(Boolean)
  );
}

/**
 * Find an existing organization for an incoming record. Only explicit aliases, an official domain
 * or a GitHub org with a strongly overlapping name are used. A shared GitHub org alone is not enough.
 */
export function findOrganizationMatch<
  T extends {
    name: string;
    website?: string;
    github_org?: string;
    aliases?: string[];
  }
>(existing: T[], incoming: T): T | undefined {
  const incomingNames = organizationNameKeys(incoming);
  const incomingDomain = organizationDomain(incoming.website);
  for (const candidate of existing) {
    for (const key of organizationNameKeys(candidate)) {
      if (incomingNames.has(key)) return candidate;
    }
  }
  if (incomingDomain) {
    const byDomain = existing.find(
      (candidate) => organizationDomain(candidate.website) === incomingDomain
    );
    if (byDomain) return byDomain;
  }
  if (incoming.github_org) {
    const byGithub = existing.find(
      (candidate) =>
        candidate.github_org?.toLowerCase() === incoming.github_org?.toLowerCase() &&
        organizationNameSimilarity(candidate.name, incoming.name) >= 0.6
    );
    if (byGithub) return byGithub;
  }
  return undefined;
}

/** Merge incoming values into an existing organization without replacing curated identity fields. */
export function mergeOrganizationRecords<
  T extends {
    name: string;
    website?: string;
    country: string;
    city?: string;
    coordinates?: unknown;
    associated_projects: string[];
    partnerships: string[];
    funders: string[];
    staff: string[];
    github_org?: string;
    linkedin?: string;
    aliases?: string[];
    provenance: Record<string, unknown[]>;
  }
>(canonical: T, incoming: T): T {
  const union = (left: string[], right: string[]) => Array.from(new Set([...left, ...right]));
  const provenance = { ...canonical.provenance };
  for (const [key, entries] of Object.entries(incoming.provenance ?? {})) {
    provenance[key] = [
      ...((provenance[key] as unknown[] | undefined) ?? []),
      ...(entries as unknown[])
    ];
  }
  // "Unknown" is a placeholder, not a country: a later record that knows the country fills it in.
  const knownCountry = (country: string) => (country && country !== "Unknown" ? country : "");
  const aliases = union(canonical.aliases ?? [], [
    incoming.name,
    ...(incoming.aliases ?? [])
  ]).filter((alias) => alias !== canonical.name);
  return {
    ...canonical,
    website: canonical.website || incoming.website || "",
    country:
      knownCountry(canonical.country) ||
      knownCountry(incoming.country) ||
      canonical.country ||
      incoming.country,
    city: canonical.city || incoming.city || "",
    coordinates: canonical.coordinates ?? incoming.coordinates ?? null,
    associated_projects: union(canonical.associated_projects, incoming.associated_projects),
    partnerships: union(canonical.partnerships, incoming.partnerships),
    funders: union(canonical.funders, incoming.funders),
    staff: union(canonical.staff, incoming.staff),
    github_org: canonical.github_org || incoming.github_org || "",
    linkedin: canonical.linkedin || incoming.linkedin || "",
    aliases,
    provenance
  };
}
