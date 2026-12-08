/**
 * Audit organization identity candidates.
 *
 * This script only reports. It does not merge records automatically; name/domain/GitHub signals are
 * evidence for review, not proof that two entities are the same legal organization.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Organization } from "../../src/lib/schema.js";
import { writeJsonFile } from "../lib/io.js";

import {
  normalizeOrganizationName,
  organizationDomain,
  organizationNameSimilarity,
  organizationNameTokens
} from "../../src/lib/organization.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("data/processed/organization-duplicates.json");

function normalizedLinkedin(url: string | undefined): string {
  return (url ?? "").trim().toLowerCase().replace(/\/$/, "");
}

export type DuplicateConfidence = "high" | "medium";

export interface OrganizationDuplicateCandidate {
  a: { id: string; name: string; country: string; projects: string[]; website: string };
  b: { id: string; name: string; country: string; projects: string[]; website: string };
  confidence: DuplicateConfidence;
  similarity: number;
  reasons: string[];
  sharedProjects: string[];
}

function candidateReasons(
  a: Organization,
  b: Organization
): {
  confidence: DuplicateConfidence;
  reasons: string[];
  similarity: number;
} | null {
  const similarity = Math.round(organizationNameSimilarity(a.name, b.name) * 100) / 100;
  const sameName = normalizeOrganizationName(a.name) === normalizeOrganizationName(b.name);
  const sameDomain =
    organizationDomain(a.website) !== "" &&
    organizationDomain(a.website) === organizationDomain(b.website);
  const sameGithub =
    a.github_org !== "" && a.github_org.toLowerCase() === b.github_org.toLowerCase();
  const sameLinkedin =
    normalizedLinkedin(a.linkedin) !== "" &&
    normalizedLinkedin(a.linkedin) === normalizedLinkedin(b.linkedin);
  const sharedProjects = a.associated_projects.filter((project) =>
    b.associated_projects.includes(project)
  );
  const containment =
    normalizeOrganizationName(a.name).includes(normalizeOrganizationName(b.name)) ||
    normalizeOrganizationName(b.name).includes(normalizeOrganizationName(a.name));

  if (sameDomain || sameLinkedin) {
    return {
      confidence: "high",
      reasons: [sameDomain ? "same website domain" : "same LinkedIn URL"],
      similarity
    };
  }
  if (sameName) {
    return { confidence: "high", reasons: ["same normalized name"], similarity };
  }
  if (sameGithub && similarity >= 0.5) {
    return {
      confidence: "high",
      reasons: ["same GitHub organization and overlapping name"],
      similarity
    };
  }
  if (
    containment &&
    sharedProjects.length > 0 &&
    (similarity >= 0.34 ||
      Math.min(organizationNameTokens(a.name).size, organizationNameTokens(b.name).size) <= 2)
  ) {
    return {
      confidence: "medium",
      reasons: ["one name contains the other", "shared associated project"],
      similarity
    };
  }
  if (similarity >= 0.8 && a.country === b.country) {
    return {
      confidence: "medium",
      reasons: ["high name similarity", "same country"],
      similarity
    };
  }
  return null;
}

async function main(): Promise<void> {
  const dataset = JSON.parse(await readFile(ATLAS_PATH, "utf8")) as {
    generated_at: string;
    organizations: Organization[];
  };
  const organizations = dataset.organizations;
  const candidates: OrganizationDuplicateCandidate[] = [];

  for (let i = 0; i < organizations.length; i += 1) {
    for (let j = i + 1; j < organizations.length; j += 1) {
      const a = organizations[i];
      const b = organizations[j];
      const match = candidateReasons(a, b);
      if (!match) continue;
      candidates.push({
        a: {
          id: a.id,
          name: a.name,
          country: a.country,
          projects: a.associated_projects,
          website: a.website ?? ""
        },
        b: {
          id: b.id,
          name: b.name,
          country: b.country,
          projects: b.associated_projects,
          website: b.website ?? ""
        },
        confidence: match.confidence,
        similarity: match.similarity,
        reasons: match.reasons,
        sharedProjects: a.associated_projects.filter((project) =>
          b.associated_projects.includes(project)
        )
      });
    }
  }

  candidates.sort(
    (left, right) =>
      (left.confidence === right.confidence ? 0 : left.confidence === "high" ? -1 : 1) ||
      right.similarity - left.similarity ||
      left.a.name.localeCompare(right.a.name)
  );

  const report = {
    schema_version: "1.0.0",
    generated_at: dataset.generated_at,
    source: "data/processed/atlas.json",
    method:
      "Review candidates only. Signals: normalized name (legal suffixes removed), website domain, LinkedIn URL, GitHub organization plus name overlap, name containment plus shared project, high name similarity plus country. None proves legal identity.",
    stats: {
      organizations: organizations.length,
      candidates: candidates.length,
      high_confidence: candidates.filter((candidate) => candidate.confidence === "high").length,
      medium_confidence: candidates.filter((candidate) => candidate.confidence === "medium").length
    },
    candidates
  };

  console.log(
    `[organization-duplicates] ${report.stats.candidates} candidates (${report.stats.high_confidence} high, ${report.stats.medium_confidence} medium) across ${organizations.length} organizations`
  );
  for (const candidate of candidates) {
    console.log(
      `- [${candidate.confidence}] ${candidate.a.id} ↔ ${candidate.b.id} | ${candidate.reasons.join("; ")} | shared: ${candidate.sharedProjects.join(", ") || "none"}`
    );
  }
  await writeJsonFile(OUT_PATH, report);
  console.log(`[organization-duplicates] Wrote ${OUT_PATH}`);
}

main().catch((error) => {
  console.error("[organization-duplicates]", error);
  process.exit(1);
});
