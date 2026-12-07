/**
 * Generate the versioned public graph API from the current Atlas snapshot.
 *
 * The legacy `public/api/graph.json` is left untouched for compatibility.
 * This file is deterministic: it is a pure function of `data/processed/atlas.json`.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../src/lib/schema.js";
import { serializeGraph } from "../src/lib/graph/serialize.js";
import { writeJsonFile } from "./lib/io.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const OUT_PATH = path.resolve("public/api/graph-v2.json");

async function run(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const graph = serializeGraph(dataset);
  await writeJsonFile(OUT_PATH, graph);
  console.log(
    `[generate-graph] ${graph.stats.visibleNodes} connected entities, ${graph.stats.visibleEdges} recorded edges, ${graph.stats.isolates} isolates, ${graph.issues.length} issues → ${OUT_PATH}`
  );
}

run().catch((error) => {
  console.error("[generate-graph]", error);
  process.exit(1);
});
