/**
 * Collect bounded repository technical profiles.
 *
 * Usage:
 *   npm run technical:collect -- --project bebbo-parenting-app
 *   npm run technical:collect -- --repo https://github.com/UNICEFECAR/parenting-app-bebbo-mobile
 *   npm run technical:collect -- --missing --limit 10
 *   npm run technical:collect -- --project chamilo --dry-run
 *
 * Reads only the languages endpoint and a bounded set of manifests/configuration files. It never
 * installs or executes project code and never resolves transitive dependencies.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema, type AtlasDataset, type Repository } from "../src/lib/schema.js";
import {
  buildRepositoryProfile,
  detectTechnologies,
  type RepositoryTechnicalProfile,
  type TechnologyEvidence
} from "../src/lib/technology.js";
import { parseGitHubRepository } from "../src/lib/repository.js";
import { fetchJsonWithCache } from "./lib/fetch.js";
import { writeJsonFile } from "./lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("data/processed/technical-profiles.json");
const GITHUB_API = "https://api.github.com";
const MAX_FILES = 25;
const MAX_FILE_BYTES = 256 * 1024;

interface GhContent {
  name: string;
  path: string;
  type: "file" | "dir" | "symlink" | "submodule";
  content?: string;
  encoding?: string;
  size?: number;
}

const ROOT_MANIFESTS = [
  "package.json",
  "composer.json",
  "pyproject.toml",
  "requirements.txt",
  "Pipfile",
  "pom.xml",
  "build.gradle",
  "build.gradle.kts",
  "go.mod",
  "Cargo.toml",
  "Gemfile",
  "pubspec.yaml",
  "Dockerfile",
  "docker-compose.yml",
  "docker-compose.yaml",
  "compose.yml",
  "compose.yaml",
  "openapi.yaml",
  "openapi.yml",
  "openapi.json",
  "swagger.yaml",
  "swagger.yml",
  "swagger.json",
  "jest.config.js",
  "jest.config.ts",
  "vitest.config.ts",
  "playwright.config.ts",
  "cypress.config.ts",
  "phpunit.xml",
  "pytest.ini"
];

function valueFor(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === name && args[index + 1]) values.push(args[index + 1]);
  }
  return values;
}

function hasFlag(args: string[], name: string): boolean {
  return args.includes(name);
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

function cacheKey(owner: string, repo: string, suffix: string): string {
  return `github/${owner}-${repo}-${suffix}`.replace(/[^a-zA-Z0-9/_-]+/g, "-");
}

async function listDirectory(owner: string, repo: string, directory: string): Promise<GhContent[]> {
  const encoded = directory.split("/").filter(Boolean).map(encodeURIComponent).join("/");
  const data = await fetchJsonWithCache<GhContent[]>(
    `${GITHUB_API}/repos/${owner}/${repo}/contents/${encoded}`,
    {
      cacheKey: cacheKey(owner, repo, `contents-${encoded.replace(/\//g, "-")}`),
      headers: githubHeaders(),
      timeoutMs: 20_000
    }
  );
  return Array.isArray(data) ? data : [];
}

async function readFileContent(
  owner: string,
  repo: string,
  filePath: string
): Promise<string | null> {
  const encoded = filePath.split("/").map(encodeURIComponent).join("/");
  const data = await fetchJsonWithCache<GhContent>(
    `${GITHUB_API}/repos/${owner}/${repo}/contents/${encoded}`,
    {
      cacheKey: cacheKey(owner, repo, `contents-${encoded.replace(/\//g, "-")}`),
      headers: githubHeaders(),
      timeoutMs: 20_000
    }
  );
  if (!data?.content || data.encoding !== "base64") return null;
  if ((data.size ?? 0) > MAX_FILE_BYTES) return null;
  return Buffer.from(data.content, "base64").toString("utf8");
}

async function collectRepository(
  repository: Repository
): Promise<{ profile: RepositoryTechnicalProfile | null; filesRead: number; error?: string }> {
  const parsed = parseGitHubRepository(repository.url);
  if (!parsed) return { profile: null, filesRead: 0, error: "not a GitHub repository" };
  const base = `${GITHUB_API}/repos/${parsed.owner}/${parsed.repo}`;
  const observedAt = new Date().toISOString();

  const [languages, rootItems] = await Promise.all([
    fetchJsonWithCache<Record<string, number>>(`${base}/languages`, {
      cacheKey: cacheKey(parsed.owner, parsed.repo, "languages"),
      headers: githubHeaders(),
      timeoutMs: 20_000
    }),
    listDirectory(parsed.owner, parsed.repo, "")
  ]);

  const filePaths = new Set<string>();
  for (const item of rootItems) {
    if (item.type === "file" && ROOT_MANIFESTS.includes(item.name)) filePaths.add(item.name);
  }
  const workflowItems = rootItems.some((item) => item.type === "dir" && item.name === ".github")
    ? await listDirectory(parsed.owner, parsed.repo, ".github/workflows")
    : [];
  for (const item of workflowItems.filter((entry) => /\.ya?ml$/i.test(entry.name)).slice(0, 5)) {
    filePaths.add(`.github/workflows/${item.name}`);
  }
  for (const directory of ["k8s", "kubernetes", "helm"]) {
    if (!rootItems.some((item) => item.type === "dir" && item.name === directory)) continue;
    const items = await listDirectory(parsed.owner, parsed.repo, directory);
    for (const item of items.filter((entry) => entry.type === "file").slice(0, 3)) {
      filePaths.add(`${directory}/${item.name}`);
    }
  }

  const evidence: TechnologyEvidence[] = [];
  let filesRead = 0;
  for (const filePath of Array.from(filePaths).sort().slice(0, MAX_FILES)) {
    const content = await readFileContent(parsed.owner, parsed.repo, filePath);
    if (content == null) continue;
    filesRead += 1;
    evidence.push(
      ...detectTechnologies({
        repositoryId: repository.url,
        path: filePath,
        content,
        fileUrl: `https://github.com/${parsed.owner}/${parsed.repo}/blob/HEAD/${filePath}`,
        observedAt
      })
    );
  }

  return {
    profile: buildRepositoryProfile({
      repositoryId: repository.url,
      revision: repository.latest_commit,
      languages,
      technologies: evidence,
      observedAt
    }),
    filesRead
  };
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const projectIds = valueFor(args, "--project").flatMap((value) =>
    value
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean)
  );
  const repositoryUrls = valueFor(args, "--repo");
  const missingOnly = hasFlag(args, "--missing");
  const dryRun = hasFlag(args, "--dry-run");
  const limit = Number(valueFor(args, "--limit")[0] ?? "10");

  if (projectIds.length === 0 && repositoryUrls.length === 0 && !missingOnly) {
    console.error("Specify --project <id>, --repo <url> or --missing. Add --dry-run to inspect.");
    process.exit(1);
  }

  const dataset: AtlasDataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(ATLAS_PATH, "utf8"))
  );
  let previous: RepositoryTechnicalProfile[] = [];
  try {
    previous =
      (
        JSON.parse(await readFile(OUT_PATH, "utf8")) as {
          repositories?: RepositoryTechnicalProfile[];
        }
      ).repositories ?? [];
  } catch {
    previous = [];
  }
  const previousByRepository = new Map(previous.map((profile) => [profile.repositoryId, profile]));
  const projectByRepository = new Map<string, string>();
  for (const project of dataset.projects) {
    for (const url of project.repository_urls) projectByRepository.set(url, project.id);
  }

  const selected = dataset.repositories
    .filter((repository) => {
      if (repository.platform !== "github") return false;
      if (repositoryUrls.length > 0 && !repositoryUrls.includes(repository.url)) return false;
      const projectId = projectByRepository.get(repository.url);
      if (projectIds.length > 0 && (!projectId || !projectIds.includes(projectId))) return false;
      if (missingOnly && previousByRepository.has(repository.url)) return false;
      return true;
    })
    .slice(0, Math.max(1, Number.isFinite(limit) ? limit : 10));

  if (selected.length === 0) {
    console.log("[technical] No repositories matched.");
    return;
  }
  if (!process.env.GITHUB_TOKEN) {
    console.warn(
      "[technical] GITHUB_TOKEN is not set; unauthenticated limits may stop a larger run."
    );
  }

  const profiles: RepositoryTechnicalProfile[] = [];
  const failures: { repositoryId: string; error: string }[] = [];
  for (const repository of selected) {
    try {
      const result = await collectRepository(repository);
      if (result.profile) profiles.push(result.profile);
      if (result.error) failures.push({ repositoryId: repository.url, error: result.error });
      console.log(
        `[technical] ${repository.url}: ${result.profile?.technologies.length ?? 0} technologies from ${result.filesRead} files`
      );
    } catch (error) {
      failures.push({
        repositoryId: repository.url,
        error: error instanceof Error ? error.message : String(error)
      });
    }
  }

  const merged = new Map(previousByRepository);
  for (const profile of profiles) merged.set(profile.repositoryId, profile);
  const report = {
    schema_version: "1.0.0",
    generated_at: dataset.generated_at,
    source_snapshot: {
      projects: dataset.projects.length,
      repositories: dataset.repositories.length
    },
    method: {
      languages: "GitHub /languages raw byte counts; percentages are calculated from those bytes.",
      manifests:
        "A bounded set of root manifests, CI workflows, deployment descriptors and API/testing/localization configuration files. Text is parsed; nothing is executed.",
      rules:
        "Controlled package and file rules only. Development dependencies are never runtime dependencies.",
      limitations:
        "The default branch is read. A dependency declaration is not a deployed version, SDK availability is not service use, and the profile is not a security or health assessment."
    },
    repositories: Array.from(merged.values()).sort((left, right) =>
      left.repositoryId.localeCompare(right.repositoryId)
    ),
    coverage: {
      repositories_with_profiles: merged.size,
      repositories_in_atlas: dataset.repositories.length,
      selected: selected.length,
      collected: profiles.length,
      failures
    }
  };

  console.log(
    `[technical] ${report.coverage.repositories_with_profiles}/${report.coverage.repositories_in_atlas} repositories have profiles; ${failures.length} failed`
  );
  if (dryRun) {
    console.log("[technical] Dry run; no files written.");
    return;
  }
  await writeJsonFile(OUT_PATH, report);
  console.log(`[technical] Wrote ${OUT_PATH}`);
}

run().catch((error) => {
  console.error("[technical]", error);
  process.exit(1);
});
