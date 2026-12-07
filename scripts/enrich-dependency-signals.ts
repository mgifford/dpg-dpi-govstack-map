/**
 * One-off enrichment for dependency vulnerability signals:
 *   - GitHub dependency-graph SBOM → package purls
 *   - OSV batch query for exact versions
 *
 * This is not a freshness score and not a Dependabot alert count. It answers: how many packages in
 * the SBOM have a known OSV advisory for the exact version recorded?
 *
 * Usage:
 *   GITHUB_TOKEN=... ./node_modules/.bin/tsx scripts/enrich-dependency-signals.ts
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  atlasDatasetSchema,
  type AtlasDataset,
  type Project,
  type Repository
} from "../src/lib/schema.js";
import { finalizeCommunityHealthDataset } from "../src/lib/community-health.js";
import { fetchJsonWithCache } from "./lib/fetch.js";
import { writeJsonFile } from "./lib/io.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OSV_BATCH_SIZE = 500;
const TIMEOUT_MS = 30_000;

interface SbomPackage {
  name?: string;
  versionInfo?: string;
  externalRefs?: {
    referenceType?: string;
    referenceLocator?: string;
  }[];
}

interface SbomResult {
  sbom?: { packages?: SbomPackage[] };
}

interface OsvBatchResult {
  results?: { vulns?: { id?: string }[] }[];
}

function githubHeaders(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN;
  if (!token) return { Accept: "application/vnd.github+json" };
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28"
  };
}

function ownerRepo(url: string): [string, string] | null {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?$/);
  return match ? [match[1], match[2]] : null;
}

function purlsOf(sbom: SbomResult): string[] {
  const purls = new Set<string>();
  for (const pkg of sbom.sbom?.packages ?? []) {
    for (const ref of pkg.externalRefs ?? []) {
      if (ref.referenceType === "purl" && ref.referenceLocator?.startsWith("pkg:")) {
        purls.add(ref.referenceLocator);
      }
    }
  }
  return Array.from(purls);
}

async function fetchSbom(owner: string, repo: string): Promise<SbomResult | null> {
  return fetchJsonWithCache<SbomResult>(
    `https://api.github.com/repos/${owner}/${repo}/dependency-graph/sbom`,
    {
      cacheKey: `github/dependency-graph/${owner}-${repo}`,
      headers: githubHeaders(),
      timeoutMs: TIMEOUT_MS
    }
  );
}

async function queryOsv(purls: string[]): Promise<Map<string, string[]>> {
  const results = new Map<string, string[]>();
  for (let index = 0; index < purls.length; index += OSV_BATCH_SIZE) {
    const chunk = purls.slice(index, index + OSV_BATCH_SIZE);
    const key = createHash("sha256").update(chunk.join("\n")).digest("hex");
    const data = await fetchJsonWithCache<OsvBatchResult>("https://api.osv.dev/v1/querybatch", {
      cacheKey: `osv/batch-${key}`,
      headers: { "Content-Type": "application/json" },
      method: "POST",
      body: JSON.stringify({ queries: chunk.map((purl) => ({ package: { purl } })) }),
      timeoutMs: TIMEOUT_MS
    });
    const batchResults = data?.results;
    if (!Array.isArray(batchResults) || batchResults.length !== chunk.length) {
      throw new Error(`OSV batch ${key} did not return one result per query`);
    }
    chunk.forEach((purl, offset) => {
      const ids = (batchResults[offset].vulns ?? [])
        .map((vulnerability) => vulnerability.id)
        .filter((id): id is string => Boolean(id));
      results.set(purl, ids);
    });
    console.log(
      `[enrich-dependency-signals] OSV ${Math.min(index + OSV_BATCH_SIZE, purls.length)}/${purls.length}`
    );
  }
  return results;
}

function mergeProvenance(
  repository: Repository,
  entries: Repository["provenance"]
): Repository["provenance"] {
  return { ...repository.provenance, ...entries };
}

async function main(): Promise<void> {
  if (!process.env.GITHUB_TOKEN) {
    console.error("[enrich-dependency-signals] GITHUB_TOKEN is required for the SBOM endpoint.");
    process.exit(1);
  }

  const dataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(ATLAS_PATH, "utf8"))
  ) as AtlasDataset;
  const repositoryByUrl = new Map(
    dataset.repositories.map((repository) => [
      repository.url
        .toLowerCase()
        .replace(/\.git$/, "")
        .replace(/\/+$/, ""),
      repository
    ])
  );
  const purlsByRepository = new Map<string, string[]>();
  const allPurls = new Set<string>();

  for (let index = 0; index < dataset.projects.length; index += 5) {
    const batch = dataset.projects.slice(index, index + 5);
    await Promise.all(
      batch.map(async (project) => {
        const url = project.repository_urls.find((candidate) => candidate.includes("github.com"));
        const repository = url
          ? repositoryByUrl.get(
              url
                .toLowerCase()
                .replace(/\.git$/, "")
                .replace(/\/+$/, "")
            )
          : undefined;
        if (!repository || repository.platform !== "github") return;
        const pair = ownerRepo(repository.url);
        if (!pair) return;
        const sbom = await fetchSbom(pair[0], pair[1]);
        if (!sbom) return;
        const purls = purlsOf(sbom);
        if (purls.length === 0) return;
        purlsByRepository.set(repository.url, purls);
        purls.forEach((purl) => allPurls.add(purl));
      })
    );
    if (index + 5 < dataset.projects.length) {
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    console.log(
      `[enrich-dependency-signals] SBOM ${Math.min(index + 5, dataset.projects.length)}/${dataset.projects.length}`
    );
  }

  const osv = await queryOsv(Array.from(allPurls));
  const now = new Date().toISOString();

  const repositories = dataset.repositories.map((repository) => {
    const purls = purlsByRepository.get(repository.url);
    if (!purls || purls.length === 0) return repository;

    let vulnerablePackages = 0;
    const advisories = new Set<string>();
    for (const purl of purls) {
      const ids = osv.get(purl) ?? [];
      if (ids.length > 0) vulnerablePackages += 1;
      ids.forEach((id) => advisories.add(id));
    }

    return {
      ...repository,
      sbom_package_count: purls.length,
      vulnerable_dependency_packages: vulnerablePackages,
      vulnerable_dependency_advisories: advisories.size,
      dependency_scan_checked_at: now,
      provenance: mergeProvenance(repository, {
        dependency_scan: [
          {
            source: "GitHub dependency graph SBOM + OSV API",
            retrieved_at: now,
            confidence: 0.8,
            kind: "scraped",
            note: `Queried ${purls.length} purls against OSV for the exact SBOM version; ${vulnerablePackages} packages had at least one advisory.`
          }
        ]
      })
    } satisfies Repository;
  });

  const finalized: AtlasDataset = {
    ...dataset,
    projects: finalizeCommunityHealthDataset(dataset.projects, repositories, {
      referenceDate: new Date(now)
    }),
    repositories
  };

  await writeJsonFile(ATLAS_PATH, finalized, { compact: true });
  await generateDatasets(finalized);
  await generateSearchIndex(finalized);
  const withScan = repositories.filter(
    (repository) => repository.sbom_package_count != null
  ).length;
  const vulnerable = repositories.filter(
    (repository) => (repository.vulnerable_dependency_packages ?? 0) > 0
  ).length;
  console.log(
    `[enrich-dependency-signals] ${withScan} repositories scanned; ${vulnerable} have at least one vulnerable package.`
  );
}

main().catch((error) => {
  console.error("[enrich-dependency-signals]", error);
  process.exit(1);
});
