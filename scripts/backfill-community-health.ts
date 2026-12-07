/**
 * One-time (and safe to re-run) backfill of the Community Health provenance layer.
 *
 * It does not fetch anything. It reads the current processed snapshot, decides which maturity
 * scores are curated versus derived, refreshes only the derived ones, attaches the assessment to
 * every project, and regenerates the JSON/CSV/search outputs from that same snapshot.
 *
 * Usage:
 *   ./node_modules/.bin/tsx scripts/backfill-community-health.ts
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import { atlasDatasetSchema, type AtlasDataset } from "../src/lib/schema.js";
import { finalizeCommunityHealthDataset } from "../src/lib/community-health.js";
import { generateDatasets } from "./generate-datasets.js";
import { generateSearchIndex } from "./generate-search-index.js";
import { writeJsonFile } from "./lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const MANUAL_PATH = path.resolve("data/manual/projects.yml");

type ManualProject = Record<string, unknown> & { id?: string };

async function manualProjects(): Promise<Map<string, ManualProject>> {
  const raw = await readFile(MANUAL_PATH, "utf8");
  const records = YAML.parse(raw) as ManualProject[];
  return new Map(
    records
      .filter((record): record is ManualProject & { id: string } => Boolean(record.id))
      .map((record) => [record.id, record])
  );
}

async function main(): Promise<void> {
  const [raw, curated] = await Promise.all([readFile(ATLAS_PATH, "utf8"), manualProjects()]);
  const source = JSON.parse(raw) as { projects?: Record<string, unknown>[] };
  if (!Array.isArray(source.projects)) {
    throw new Error("atlas.json has no projects array");
  }

  // Mark curated records before parsing. Without this, a record that already has maturity_scores
  // would be treated as curated and a derived record would keep stale scores.
  //
  // Curated scores are restored from data/manual/projects.yml because earlier enrichment runs
  // overwrote some of them with formula results. Repository facts stay current; the human score
  // is preserved instead of being silently replaced.
  const projects = source.projects.map((project) => {
    const id = String(project.id);
    const manual = curated.get(id);
    const basis = manual ? "curated" : "derived";
    if (!manual) return { ...project, maturity_scores_basis: basis };
    const provenance = (project.provenance as Record<string, unknown> | undefined) ?? {};
    const curatedEntry = {
      source: "Atlas manual seed",
      retrieved_at: manual.last_updated ?? project.last_updated,
      confidence: 0.7,
      kind: "manual" as const,
      note: "Curated score preserved; repository facts were refreshed."
    };
    return {
      ...project,
      provenance: {
        ...provenance,
        ...(manual.activity_score != null ? { activity_score: [curatedEntry] } : {}),
        ...(manual.sustainability_score != null ? { sustainability_score: [curatedEntry] } : {})
      },
      maturity_scores_basis: basis,
      ...(manual.activity_score != null ? { activity_score: manual.activity_score } : {}),
      ...(manual.sustainability_score != null
        ? { sustainability_score: manual.sustainability_score }
        : {}),
      ...(manual.ecosystem_score != null ? { ecosystem_score: manual.ecosystem_score } : {}),
      ...(manual.accessibility_score != null
        ? { accessibility_score: manual.accessibility_score }
        : {}),
      ...(manual.maturity_level != null ? { maturity_level: manual.maturity_level } : {}),
      ...(manual.maturity_scores != null ? { maturity_scores: manual.maturity_scores } : {})
    };
  });

  const parsed = atlasDatasetSchema.parse({ ...source, projects });
  const referenceDate = new Date();
  const finalized: AtlasDataset = {
    ...parsed,
    projects: finalizeCommunityHealthDataset(parsed.projects, parsed.repositories, {
      referenceDate
    })
  };

  await writeJsonFile(ATLAS_PATH, finalized, { compact: true });
  await generateDatasets(finalized);
  await generateSearchIndex(finalized);

  const snapshots = finalized.projects.filter((project) => project.community_health.assessment);
  console.log(
    `[backfill-community-health] Wrote assessments for ${snapshots.length} of ${finalized.projects.length} projects.`
  );
  console.log(`[backfill-community-health] Reference date: ${referenceDate.toISOString()}`);
}

main().catch((error) => {
  console.error("[backfill-community-health]", error);
  process.exit(1);
});
