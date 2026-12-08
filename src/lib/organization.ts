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
