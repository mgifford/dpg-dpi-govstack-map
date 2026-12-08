/**
 * Graph/API/page parity check.
 *
 * Runs after `astro build` so it can compare:
 *  - the committed atlas snapshot
 *  - public/api/graph-v2.json
 *  - the graph data embedded in dist/graph/index.html
 *  - the legacy public/api/graph.json
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { atlasDatasetSchema } from "../../src/lib/schema.js";
import { buildGraph } from "../../src/lib/graph/build.js";
import { RELATIONSHIP_OVERRIDES, relationshipKey } from "../../src/lib/graph/identity.js";
import { serializeGraph, GRAPH_API_VERSION } from "../../src/lib/graph/serialize.js";
import { serializeCapabilities } from "../../src/lib/graph/capabilities.js";

const ATLAS_PATH = path.resolve("data/processed/atlas.json");
const V2_PATH = path.resolve("public/api/graph-v2.json");
const LEGACY_PATH = path.resolve("public/api/graph.json");
const HTML_PATH = path.resolve("dist/graph/index.html");
const CAPABILITIES_PATH = path.resolve("public/api/graph-capabilities.json");
const CAPABILITIES_CSV_PATH = path.resolve("public/api/graph-capabilities.csv");
const CAPABILITIES_HTML_PATH = path.resolve("dist/capabilities/index.html");

interface PageGraphData {
  nodes: { key: string }[];
  edges: { id: string; sourceKey: string; targetKey: string }[];
}

let failed = false;
const check = (name: string, ok: boolean, detail: string) => {
  console.log(`${ok ? "✓" : "✗"} ${name} — ${detail}`);
  if (!ok) failed = true;
};

function equalSets(left: string[], right: string[]): boolean {
  if (left.length !== right.length) return false;
  const a = [...left].sort();
  const b = [...right].sort();
  return a.every((value, index) => value === b[index]);
}

/** Stable JSON so key order cannot hide (or cause) a false mismatch. */
function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value != null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left.localeCompare(right)
    );
    return `{${entries
      .map(([key, nested]) => `${JSON.stringify(key)}:${stableJson(nested)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function contentHash(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

async function run(): Promise<void> {
  const dataset = atlasDatasetSchema.parse(JSON.parse(await readFile(ATLAS_PATH, "utf8")));
  const expected = serializeGraph(dataset);
  const expectedCapabilities = serializeCapabilities(dataset);
  const actual = JSON.parse(await readFile(V2_PATH, "utf8"));
  const legacy = JSON.parse(await readFile(LEGACY_PATH, "utf8"));
  const html = await readFile(HTML_PATH, "utf8");
  const capabilities = JSON.parse(await readFile(CAPABILITIES_PATH, "utf8"));
  const capabilitiesCsv = await readFile(CAPABILITIES_CSV_PATH, "utf8");
  const capabilitiesHtml = await readFile(CAPABILITIES_HTML_PATH, "utf8");
  const graph = buildGraph(dataset);

  check(
    "graph-v2 schema version matches the serializer",
    actual.schema_version === GRAPH_API_VERSION,
    String(actual.schema_version)
  );
  check(
    "graph-v2 is generated from the same snapshot",
    actual.graph_id === expected.graph_id && actual.generated_at === dataset.generated_at,
    actual.graph_id
  );
  check(
    "graph-v2 source counts match atlas",
    actual.source_snapshot.projects === dataset.projects.length &&
      actual.source_snapshot.organizations === dataset.organizations.length &&
      actual.source_snapshot.standards === dataset.standards.length &&
      actual.source_snapshot.relationships === dataset.relationships.length,
    JSON.stringify(actual.source_snapshot)
  );

  const nodeKeys = actual.nodes.map((node: { key: string }) => node.key);
  const edgeIds = actual.edges.map((edge: { id: string }) => edge.id);
  check(
    "graph-v2 node keys are unique",
    new Set(nodeKeys).size === nodeKeys.length,
    `${nodeKeys.length} nodes`
  );
  check(
    "graph-v2 edge ids are unique",
    new Set(edgeIds).size === edgeIds.length,
    `${edgeIds.length} edges`
  );
  check(
    "graph-v2 edges reference existing nodes",
    actual.edges.every(
      (edge: { sourceKey: string; targetKey: string }) =>
        nodeKeys.includes(edge.sourceKey) && nodeKeys.includes(edge.targetKey)
    ),
    "all endpoints resolved"
  );
  check(
    "graph-v2 includes standards",
    actual.nodes.some((node: { kind: string }) => node.kind === "standard"),
    `${actual.nodes.filter((node: { kind: string }) => node.kind === "standard").length} standards`
  );
  check(
    "graph-v2 stats and isolate list agree",
    actual.stats.visibleNodes === actual.stats.entities - actual.isolates.length &&
      actual.stats.visibleEdges === actual.edges.length,
    JSON.stringify(actual.stats)
  );
  const metadataEdgeIds = actual.metadata_edges.map((edge: { id: string }) => edge.id);
  const evidenceIds = new Set(
    actual.metadata_evidence.map((evidence: { id: string }) => evidence.id)
  );
  check(
    "graph-v2 metadata edges are unique and evidenced",
    new Set(metadataEdgeIds).size === metadataEdgeIds.length &&
      actual.metadata_edges.every(
        (edge: { evidenceIds: string[]; fields: string[] }) =>
          edge.evidenceIds.length > 0 &&
          edge.fields.length > 0 &&
          edge.evidenceIds.every((id) => evidenceIds.has(id))
      ),
    `${metadataEdgeIds.length} metadata edges / ${evidenceIds.size} evidence records`
  );
  check(
    "graph-v2 metadata edges reference existing nodes",
    actual.metadata_edges.every(
      (edge: { sourceKey: string; targetKey: string }) =>
        nodeKeys.includes(edge.sourceKey) && nodeKeys.includes(edge.targetKey)
    ),
    "all metadata endpoints resolved"
  );
  check(
    "metadata edges stay separate from recorded edges",
    actual.edges.every((edge: { id: string }) => !edge.id.startsWith("meta:")) &&
      actual.metadata_edges.every((edge: { layer: string }) => edge.layer === "metadata"),
    `${actual.edges.length} recorded / ${actual.metadata_edges.length} metadata`
  );

  const scriptMatch = html.match(/<script[^>]*id="graph-data"[^>]*>([\s\S]*?)<\/script>/);
  const pageData = scriptMatch ? (JSON.parse(scriptMatch[1]) as PageGraphData) : null;
  check("built graph page embeds graph data", pageData != null, pageData ? "found" : "missing");
  if (pageData) {
    const visibleKeys = graph.visibleNodes.map((node) => node.key);
    check(
      "page and API use the same edge ids",
      equalSets(
        pageData.edges.map((edge) => edge.id),
        edgeIds
      ),
      `${pageData.edges.length} page edges / ${edgeIds.length} API edges`
    );
    check(
      "page and API use the same visible nodes",
      equalSets(
        pageData.nodes.map((node) => node.key),
        visibleKeys
      ),
      `${pageData.nodes.length} page nodes / ${visibleKeys.length} visible API nodes`
    );
    check(
      "page and API use the same endpoints",
      pageData.edges.every((edge) =>
        actual.edges.some(
          (apiEdge: { id: string; sourceKey: string; targetKey: string }) =>
            apiEdge.id === edge.id &&
            apiEdge.sourceKey === edge.sourceKey &&
            apiEdge.targetKey === edge.targetKey
        )
      ),
      "all page edges match API endpoints"
    );
    check(
      "page shows the snapshot date",
      html.includes(dataset.generated_at.slice(0, 10)),
      dataset.generated_at.slice(0, 10)
    );
    const metadataMatch = html.match(/data-metadata-edges="(\d+)"/);
    check(
      "page metadata count matches the API",
      metadataMatch != null && Number(metadataMatch[1]) === actual.metadata_edges.length,
      metadataMatch?.[1] ?? "missing"
    );
  }

  check(
    "legacy graph.json still has the recorded edges",
    Array.isArray(legacy.edges) && legacy.edges.length === dataset.relationships.length,
    `${legacy.edges?.length ?? 0} legacy edges`
  );
  check(
    "legacy graph.json remains the untyped compatibility endpoint",
    legacy.nodes.every((node: { type?: string }) => node.type !== "standard"),
    "standards are only in graph-v2"
  );
  check(
    "capabilities API is generated from the same snapshot",
    capabilities.generated_at === dataset.generated_at &&
      capabilities.source_snapshot.projects === dataset.projects.length &&
      capabilities.source_snapshot.organizations === dataset.organizations.length,
    `${capabilities.taxonomyVersion} / ${capabilities.generated_at}`
  );
  check(
    "capabilities memberships are unique and evidenced",
    new Set(
      capabilities.memberships.map(
        (membership: { themeId: string; entityKey: string }) =>
          `${membership.themeId}|${membership.entityKey}`
      )
    ).size === capabilities.memberships.length &&
      capabilities.memberships.every(
        (membership: { evidenceIds: string[] }) =>
          membership.evidenceIds.length > 0 &&
          membership.evidenceIds.every((id: string) =>
            capabilities.evidence.some((record: { id: string }) => record.id === id)
          )
      ),
    `${capabilities.memberships.length} memberships / ${capabilities.evidence.length} evidence records`
  );
  check(
    "capability matrix states are explicit",
    capabilities.matrix.rows.length === capabilities.stats.matrixRows &&
      capabilities.matrix.columns.length > 0 &&
      capabilities.matrix.rows.every(
        (row: { cells: { state: string; rawValue: string | null; evidenceId: string | null }[] }) =>
          row.cells.every(
            (cell) =>
              (cell.state === "documented" && cell.rawValue != null && cell.evidenceId != null) ||
              (cell.state === "not-mapped" && cell.rawValue == null && cell.evidenceId == null)
          )
      ),
    `${capabilities.matrix.rows.length} rows × ${capabilities.matrix.columns.length} columns`
  );
  check(
    "capabilities CSV has one row per matrix project",
    capabilitiesCsv.trim().split("\n").length === capabilities.matrix.rows.length + 1,
    `${capabilitiesCsv.trim().split("\n").length - 1} CSV rows`
  );
  check(
    "capabilities page and API agree",
    capabilitiesHtml.includes(`data-capability-matrix-rows="${capabilities.matrix.rows.length}"`) &&
      capabilitiesHtml.includes(
        `data-capability-memberships="${capabilities.stats.memberships}"`
      ) &&
      capabilitiesHtml.includes(capabilities.taxonomyVersion),
    `${capabilities.stats.memberships} memberships / ${capabilities.stats.matrixRows} rows`
  );
  const recordedKeys = new Set(
    dataset.relationships.map((relationship) =>
      relationshipKey(relationship.source, relationship.type, relationship.target)
    )
  );
  const unusedOverrides = Object.keys(RELATIONSHIP_OVERRIDES).filter(
    (key) => !recordedKeys.has(key)
  );
  check(
    "every reviewed relationship override matches a recorded relationship",
    unusedOverrides.length === 0,
    unusedOverrides.length === 0
      ? `${Object.keys(RELATIONSHIP_OVERRIDES).length} overrides`
      : unusedOverrides.join(", ")
  );
  check(
    "every recorded relationship is drawn or reported",
    graph.edges.length + graph.issues.length === dataset.relationships.length,
    `${graph.edges.length} edges / ${graph.issues.length} issues / ${dataset.relationships.length} records`
  );
  check(
    "graph-v2 matches a fresh build of the atlas",
    contentHash(actual) === contentHash(expected),
    `${actual.stats.visibleNodes} nodes / ${actual.stats.visibleEdges} edges / ${actual.metadata_edges.length} metadata links`
  );
  check(
    "capabilities API matches a fresh build of the atlas",
    contentHash(capabilities) === contentHash(expectedCapabilities),
    `${capabilities.stats.memberships} memberships / ${capabilities.stats.matrixRows} rows`
  );
}

run()
  .then(() => {
    if (failed) {
      console.error("[graph-parity] Graph API and page disagree.");
      process.exit(1);
    }
    console.log("[graph-parity] Graph API and page agree.");
  })
  .catch((error) => {
    console.error("[graph-parity]", error);
    process.exit(1);
  });
