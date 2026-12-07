/**
 * Open Health Stack (OHS) Foundation scan.
 *
 * Reads the foundation's own list of tools (https://ohs.foundation/projects) and the
 * repositories of its GitHub organisation, assigns each repository to a pillar, and flags
 * Atlas projects whose repositories belong to the foundation:
 *
 *   OHS  software from the Open Health Stack Software Foundation
 *   AIC  code in the foundation's AI Commons pillar (always also OHS)
 *
 * Flags are added to `project_types`, the same list that carries "DPG", so a registered DPG
 * that is also OHS software keeps "DPG" as its primary `project_type`.
 *
 * Configuration: data/manual/ohs-sources.yml. Workflow: docs/OHS_INTAKE.md.
 * The last scan is kept in data/processed/ohs-scan.json; when a source cannot be read, the
 * scan reuses that snapshot instead of dropping every flag.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import YAML from "yaml";
import {
  organizationSchema,
  projectSchema,
  type Organization,
  type Project
} from "../src/lib/schema.js";
import { fetchJsonWithCache, fetchTextWithCache } from "./lib/fetch.js";
import { slugify } from "./lib/normalize.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export const OHS_SOURCE = "OHS Foundation scan";
export const OHS_ORGANIZATION_ID = "ohs-foundation";
export const OHS_FLAGS = ["OHS", "AIC"] as const;

export interface OhsPillarConfig {
  id: string;
  name: string;
  section?: string;
  topics: string[];
  flags: string[];
}

export interface OhsConfig {
  projects_page: string;
  github_org: string;
  pillars: OhsPillarConfig[];
  exclude_repos: string[];
  aliases: Record<string, string>;
  pillar_overrides: Record<string, string>;
  add_missing: boolean;
}

/** One card on the foundation's projects page. */
export interface OhsTool {
  name: string;
  kind: string;
  description: string;
  status: string;
  language: string;
  pillar: string;
  section: string;
  link: string;
  /** GitHub topic when the card links a topic collection instead of one repository. */
  topic: string;
  /** Repository keys ("owner/name", lower case), after aliases are applied. */
  repos: string[];
}

/** One repository of the foundation's GitHub organisation. */
export interface OhsRepo {
  key: string;
  full_name: string;
  url: string;
  description: string;
  license: string | null;
  topics: string[];
  archived: boolean;
  pushed_at: string | null;
  pillars: string[];
  flags: string[];
}

export interface OhsSourceStatus {
  url: string;
  retrieved_at: string;
  /** fetched: read in this run (or from data/raw when the request failed; the log says so);
   *  previous: copied from the last scan; unavailable: neither. */
  status: "fetched" | "previous" | "unavailable";
}

export interface OhsAtlasEntry {
  id: string;
  name: string;
  flags: string[];
  repos: string[];
}

export interface OhsAtlasReport {
  /** Existing projects (curated or imported) flagged because the foundation hosts their code. */
  flagged: OhsAtlasEntry[];
  /** Projects the scan added: tools from the projects page and AI Commons repositories. */
  added: OhsAtlasEntry[];
  tools: Array<{ tool: string; pillar: string; covered_by: string[]; note: string }>;
  repos_not_in_atlas: string[];
}

export interface OhsScan {
  generated_at: string;
  sources: { projects_page: OhsSourceStatus; github: OhsSourceStatus };
  pillars: Array<{ id: string; name: string; flags: string[] }>;
  tools: OhsTool[];
  repos: OhsRepo[];
  /** Old repository key → current key, for repositories that moved into the organisation. */
  aliases: Record<string, string>;
  atlas?: OhsAtlasReport;
}

// ── Config ────────────────────────────────────────────────────────────────────

const CONFIG_PATH = path.resolve("data/manual/ohs-sources.yml");
export const SCAN_PATH = path.resolve("data/processed/ohs-scan.json");

export function parseOhsConfig(raw: unknown): OhsConfig {
  const value = (raw ?? {}) as Partial<OhsConfig>;
  if (!value.projects_page || !value.github_org) {
    throw new Error("ohs-sources.yml needs projects_page and github_org");
  }
  return {
    projects_page: value.projects_page,
    github_org: value.github_org,
    pillars: (value.pillars ?? []).map((pillar) => ({
      id: pillar.id,
      name: pillar.name,
      section: pillar.section,
      topics: pillar.topics ?? [],
      flags: pillar.flags?.length ? pillar.flags : ["OHS"]
    })),
    exclude_repos: (value.exclude_repos ?? []).map((name) => name.toLowerCase()),
    aliases: Object.fromEntries(
      Object.entries(value.aliases ?? {}).map(([from, to]) => [
        from.toLowerCase(),
        to.toLowerCase()
      ])
    ),
    pillar_overrides: Object.fromEntries(
      Object.entries(value.pillar_overrides ?? {}).map(([repo, pillar]) => [
        repo.toLowerCase(),
        pillar
      ])
    ),
    add_missing: value.add_missing !== false
  };
}

export async function loadOhsConfig(): Promise<OhsConfig> {
  return parseOhsConfig(YAML.parse(await readFile(CONFIG_PATH, "utf8")));
}

export async function loadPreviousScan(filePath = SCAN_PATH): Promise<OhsScan | null> {
  try {
    return JSON.parse(await readFile(filePath, "utf8")) as OhsScan;
  } catch {
    return null;
  }
}

// ── Repository keys ───────────────────────────────────────────────────────────

/** "owner/name" in lower case for a github.com repository URL; null for anything else. */
export function repoKey(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (!/^(www\.)?github\.com$/i.test(parsed.hostname)) return null;
  const [owner, name] = parsed.pathname.split("/").filter(Boolean);
  if (!owner || !name || owner === "orgs") return null;
  return `${owner}/${name.replace(/\.git$/i, "")}`.toLowerCase();
}

/** The GitHub topic of an organisation collection link (".../repositories?q=topic:x"). */
export function collectionTopic(url: string): string {
  try {
    const parsed = new URL(url);
    if (!/github\.com$/i.test(parsed.hostname)) return "";
    const match = (parsed.searchParams.get("q") ?? "").match(/topic:([a-z0-9-]+)/i);
    return match ? match[1].toLowerCase() : "";
  } catch {
    return "";
  }
}

function canonical(key: string, aliases: Record<string, string>): string {
  return aliases[key] ?? key;
}

// ── Projects page ─────────────────────────────────────────────────────────────

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  reg: "®",
  copy: "©",
  mdash: "—",
  ndash: "–",
  middot: "·",
  hellip: "…",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“"
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity[0] === "#") {
      const code =
        entity[1] === "x" || entity[1] === "X"
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function textOf(html: string): string {
  return decodeEntities(html.replace(/<svg[\s\S]*?<\/svg>/gi, "").replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function attr(tag: string, name: string): string {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  if (!match) return "";
  return decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
}

function firstText(html: string, pattern: RegExp): string {
  const match = html.match(pattern);
  return match ? textOf(match[1]) : "";
}

function hasClass(tag: string, className: string): boolean {
  return attr(tag, "class").split(/\s+/).includes(className);
}

/**
 * Parse the cards on the foundation's projects page. Each <section> with a "Pillar NN · Name"
 * heading is a pillar; each <article> in it is a tool. A card links one repository, a GitHub
 * topic collection, or (for initiatives without code yet) a page on the foundation's site.
 */
export function parseProjectsPage(html: string, config: OhsConfig): OhsTool[] {
  const tools: OhsTool[] = [];
  const sections = html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/gi);

  for (const [, sectionAttrs, body] of sections) {
    const sectionId = attr(`<section ${sectionAttrs}>`, "id");
    const heading = textOf(body).match(/Pillar\s*\d+\s*·\s*([^·]+?)\s*·/i);
    const pillar =
      config.pillars.find((p) => heading && p.name.toLowerCase() === heading[1].toLowerCase()) ??
      config.pillars.find((p) => p.section && p.section === sectionId);
    if (!heading && !pillar) continue;

    for (const [, articleAttrs, card] of body.matchAll(
      /<article\b([^>]*)>([\s\S]*?)<\/article>/gi
    )) {
      if (!hasClass(`<article ${articleAttrs}>`, "proj") && !/<h3\b/i.test(card)) continue;
      const name = firstText(card, /<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      if (!name) continue;

      const anchors = Array.from(card.matchAll(/<a\b[^>]*>/gi)).map((m) => m[0]);
      const anchor = anchors.find((tag) => hasClass(tag, "repo")) ?? anchors[0] ?? "";
      const href = attr(anchor, "href");
      let link = "";
      try {
        link = href ? new URL(href, config.projects_page).toString() : "";
      } catch {
        link = "";
      }
      // A card that only offers an email or phone link is a call for contact, not a tool;
      // contact addresses are not kept in the scan.
      if (href && !/^https?:/i.test(link)) continue;

      const tagSpan = card.match(
        /<span\b[^>]*class\s*=\s*["']?[^"'>]*\btag\b[^>]*>([\s\S]*?)<\/span>/i
      );
      const statusSpan = card.match(
        /<span\b[^>]*class\s*=\s*["']?[^"'>]*\bstatus\b[^>]*>([\s\S]*?<\/span>)?([\s\S]*?)<\/span>/i
      );

      const topic = collectionTopic(link);
      const key = topic ? null : repoKey(link);

      tools.push({
        name,
        kind: tagSpan ? textOf(tagSpan[1]) : "",
        description: firstText(card, /<p\b[^>]*>([\s\S]*?)<\/p>/i),
        status: statusSpan ? textOf(statusSpan[0]) : "",
        language: firstText(
          card,
          /<span\b[^>]*class\s*=\s*["']?lang["']?[^>]*>([\s\S]*?)<\/span>/i
        ),
        pillar: pillar?.id ?? "",
        section: sectionId,
        link,
        topic,
        repos: key ? [key] : []
      });
    }
  }

  return tools;
}

// ── GitHub organisation ───────────────────────────────────────────────────────

interface GhSearchItem {
  name: string;
  full_name: string;
  html_url: string;
  description?: string | null;
  license?: { spdx_id?: string | null } | null;
  topics?: string[];
  archived?: boolean;
  fork?: boolean;
  pushed_at?: string | null;
}

export interface GhSearchPage {
  total_count?: number;
  items?: GhSearchItem[];
}

export function parseOrgRepos(pages: GhSearchPage[], config: OhsConfig): OhsRepo[] {
  const org = config.github_org.toLowerCase();
  const seen = new Map<string, OhsRepo>();
  for (const page of pages) {
    for (const item of page.items ?? []) {
      const key = item.full_name.toLowerCase();
      const [owner, name] = key.split("/");
      if (owner !== org || config.exclude_repos.includes(name) || item.fork) continue;
      const spdx = item.license?.spdx_id ?? null;
      seen.set(key, {
        key,
        full_name: item.full_name,
        url: item.html_url,
        description: item.description ?? "",
        license: spdx && spdx !== "NOASSERTION" ? spdx : null,
        topics: (item.topics ?? []).map((t) => t.toLowerCase()).sort(),
        archived: Boolean(item.archived),
        pushed_at: item.pushed_at ?? null,
        pillars: [],
        flags: []
      });
    }
  }
  return Array.from(seen.values()).sort((a, b) => a.key.localeCompare(b.key));
}

// ── Scan ──────────────────────────────────────────────────────────────────────

const FLAG_ORDER = new Map<string, number>(OHS_FLAGS.map((flag, index) => [flag, index]));

function orderFlags(flags: Iterable<string>): string[] {
  return Array.from(new Set(flags)).sort(
    (a, b) => (FLAG_ORDER.get(a) ?? 99) - (FLAG_ORDER.get(b) ?? 99) || a.localeCompare(b)
  );
}

/**
 * Join the page and the organisation: give each repository its pillars (from GitHub topics,
 * the card that links it, or a manual override) and flags, and give each card its repositories.
 */
export function buildOhsScan(input: {
  config: OhsConfig;
  tools: OhsTool[];
  repos: OhsRepo[];
  aliases: Record<string, string>;
  sources: OhsScan["sources"];
  generatedAt: string;
}): OhsScan {
  const { config, aliases } = input;
  const pillarById = new Map(config.pillars.map((pillar) => [pillar.id, pillar]));
  const repos = input.repos.map((repo) => ({
    ...repo,
    pillars: [] as string[],
    flags: [] as string[]
  }));
  const repoByKey = new Map(repos.map((repo) => [repo.key, repo]));

  // Repositories a card links directly; a topic collection does not repeat them.
  const directlyLinked = new Set(
    input.tools.flatMap((tool) =>
      tool.topic ? [] : tool.repos.map((key) => canonical(key, aliases))
    )
  );

  const tools = input.tools.map((tool) => {
    const keys = tool.topic
      ? repos
          .filter((repo) => repo.topics.includes(tool.topic) && !directlyLinked.has(repo.key))
          .map((repo) => repo.key)
      : tool.repos.map((key) => canonical(key, aliases));
    return { ...tool, repos: Array.from(new Set(keys)).sort() };
  });

  for (const repo of repos) {
    const pillars = new Set<string>();
    for (const pillar of config.pillars) {
      if (pillar.topics.some((topic) => repo.topics.includes(topic))) pillars.add(pillar.id);
    }
    for (const tool of tools) {
      if (tool.pillar && tool.repos.includes(repo.key)) pillars.add(tool.pillar);
    }
    const override = config.pillar_overrides[repo.key.split("/")[1]];
    if (override) pillars.add(override);
    repo.pillars = Array.from(pillars).sort();
    repo.flags = orderFlags([
      "OHS",
      ...repo.pillars.flatMap((id) => pillarById.get(id)?.flags ?? [])
    ]);
  }

  // A card whose repository is missing from the organisation list (renamed and not yet
  // resolved, or listed elsewhere) still carries its pillar's flags.
  for (const tool of tools) {
    for (const key of tool.repos) {
      if (repoByKey.has(key)) continue;
      const flags = orderFlags(["OHS", ...(pillarById.get(tool.pillar)?.flags ?? [])]);
      const [, name] = key.split("/");
      const entry: OhsRepo = {
        key,
        full_name: key,
        url: `https://github.com/${key}`,
        description: "",
        license: null,
        topics: [],
        archived: false,
        pushed_at: null,
        pillars: tool.pillar ? [tool.pillar] : [],
        flags
      };
      if (name) {
        repos.push(entry);
        repoByKey.set(key, entry);
      }
    }
  }

  return {
    generated_at: input.generatedAt,
    sources: input.sources,
    pillars: config.pillars.map(({ id, name, flags }) => ({ id, name, flags })),
    tools,
    repos: repos.sort((a, b) => a.key.localeCompare(b.key)),
    aliases: Object.fromEntries(Object.entries(aliases).sort(([a], [b]) => a.localeCompare(b)))
  };
}

// ── Apply to the Atlas ────────────────────────────────────────────────────────

function pillarTag(pillarId: string): string {
  return pillarId.startsWith("ohs-") ? pillarId : `ohs-${pillarId}`;
}

type ProvenanceEntry = {
  source: string;
  retrieved_at: string;
  confidence: number;
  kind: "declared" | "inferred" | "manual" | "scraped";
  note: string;
};

/** The provenance map with its entry type spelled out (the zod record type is loose). */
function provenanceOf(project: Project): Record<string, ProvenanceEntry[]> {
  return (project.provenance ?? {}) as Record<string, ProvenanceEntry[]>;
}

function isScanAdded(project: Project): boolean {
  return provenanceOf(project).description?.[0]?.source === OHS_SOURCE;
}

/** Remove what an earlier scan added, so applying a scan twice gives the same result. */
function withoutScanFlags(project: Project, scan: OhsScan): Project {
  const flaggedBefore = (provenanceOf(project).project_types ?? []).some(
    (e) => e.source === OHS_SOURCE
  );
  if (!flaggedBefore) return project;
  const scanTags = new Set(["ohs", ...scan.pillars.map((p) => pillarTag(p.id))]);
  const provenance = { ...provenanceOf(project) };
  const kept = (provenance.project_types ?? []).filter((e) => e.source !== OHS_SOURCE);
  if (kept.length) provenance.project_types = kept;
  else delete provenance.project_types;
  return {
    ...project,
    project_types: project.project_types.filter(
      (type) => type === project.project_type || !(OHS_FLAGS as readonly string[]).includes(type)
    ),
    tags: project.tags.filter((tag) => !scanTags.has(tag)),
    provenance
  };
}

function describeRepos(keys: string[], scan: OhsScan): string {
  const moved = Object.entries(scan.aliases);
  return keys
    .map((key) => {
      const from = moved.filter(([, to]) => to === key).map(([old]) => old);
      return from.length ? `${key} (formerly ${from.join(", ")})` : key;
    })
    .join(", ");
}

function maturityFromStatus(status: string, archived: boolean): Project["maturity_level"] {
  if (archived) return "abandoned";
  const s = status.toLowerCase();
  if (s.includes("maintenance")) return "mature";
  if (s.includes("active")) return "growing";
  return "emerging";
}

function displayName(tool: OhsTool, scan: OhsScan): string {
  const pillar = scan.pillars.find((p) => p.id === tool.pillar);
  if (!pillar) return tool.name;
  const mentions = [
    /\bohs\b/i,
    /fhir/i,
    new RegExp(pillar.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i")
  ];
  return mentions.some((re) => re.test(tool.name)) ? tool.name : `${tool.name} (${pillar.name})`;
}

function newProject(input: {
  id: string;
  name: string;
  description: string;
  kind: string;
  status: string;
  pillar: string;
  projectPage: string;
  repos: OhsRepo[];
  flags: string[];
  scan: OhsScan;
  note: string;
}): Project {
  const { repos, scan } = input;
  const retrievedAt = scan.generated_at;
  const licenses = Array.from(
    new Set(repos.map((r) => r.license).filter((l): l is string => Boolean(l)))
  );
  const topics = Array.from(new Set(repos.flatMap((r) => r.topics)));
  const text = `${input.name} ${input.description} ${topics.join(" ")}`;
  const category = "Open Software";
  // The Atlas writes subcategories in lower case ("web", "backend", "library").
  const subcategory = input.kind.toLowerCase();
  const tags = Array.from(
    new Set(["ohs", ...(input.pillar ? [pillarTag(input.pillar)] : []), ...topics])
  );

  return projectSchema.parse({
    id: input.id,
    name: input.name,
    description: input.description,
    category,
    subcategory,
    project_type: "OHS",
    categories: [category],
    subcategories: subcategory ? [subcategory] : [],
    project_types: input.flags,
    tags,
    website: "",
    project_page: input.projectPage,
    repository_urls: repos.map((r) => r.url),
    documentation_urls: [],
    licenses,
    governance_model: "foundation",
    funding_model: "unknown",
    standards_alignment: /fhir/i.test(text) ? ["FHIR"] : [],
    interoperability_frameworks: [],
    deployment_countries: [],
    steward_organizations: [OHS_ORGANIZATION_ID],
    maintainers: [],
    related_projects: [],
    sdgs: [],
    dpi_domains: [],
    maturity_level: maturityFromStatus(
      input.status,
      repos.length > 0 && repos.every((r) => r.archived)
    ),
    sustainability_score: 40,
    activity_score: 0,
    ecosystem_score: 30,
    accessibility_score: 0,
    community_health: {
      commits_last_12_months: 0,
      contributors_last_12_months: 0,
      issue_closure_rate: null,
      median_issue_response_hours: 0,
      releases_last_12_months: 0,
      contributor_diversity_index: 0.2,
      governance_maturity: 50,
      documentation_quality: 30,
      onboarding_quality: 30,
      dependency_freshness: 30,
      security_advisories_open: null,
      openssf_scorecard: null
    },
    provenance: {
      description: [
        {
          source: OHS_SOURCE,
          retrieved_at: retrievedAt,
          confidence: 0.9,
          kind: "scraped",
          note: input.note
        }
      ],
      licenses: licenses.length
        ? [
            {
              source: "GitHub API",
              retrieved_at: retrievedAt,
              confidence: 0.85,
              kind: "declared",
              note: `Licence GitHub detects for ${repos.map((r) => r.key).join(", ")}.`
            }
          ]
        : [],
      project_types: [
        {
          source: OHS_SOURCE,
          retrieved_at: retrievedAt,
          confidence: 0.95,
          kind: "scraped",
          note: `Listed by the Open Health Stack Software Foundation; flags ${input.flags.join(", ")}.`
        }
      ]
    },
    last_updated: retrievedAt
  });
}

/**
 * Flag every project whose repositories belong to the foundation, and (when add_missing is on)
 * add the foundation's tools and AI Commons repositories that no project covers yet.
 * Pure: returns new arrays and a report; nothing is written.
 */
export function applyOhsScan(
  projects: Project[],
  scan: OhsScan,
  config: Pick<OhsConfig, "add_missing" | "projects_page" | "github_org">
): { projects: Project[]; organization: Organization | null; report: OhsAtlasReport } {
  const repoByKey = new Map(scan.repos.map((repo) => [repo.key, repo]));
  const lookup = (url: string): OhsRepo | undefined => {
    const key = repoKey(url);
    return key ? repoByKey.get(canonical(key, scan.aliases)) : undefined;
  };

  // Start from the curated and imported projects: drop what an earlier scan added.
  const base = projects.filter((p) => !isScanAdded(p)).map((p) => withoutScanFlags(p, scan));
  const report: OhsAtlasReport = { flagged: [], added: [], tools: [], repos_not_in_atlas: [] };
  const coveredBy = new Map<string, string[]>();

  const flagged = base.map((project) => {
    const matched = Array.from(
      new Map(
        project.repository_urls
          .map(lookup)
          .filter((r): r is OhsRepo => Boolean(r))
          .map((r) => [r.key, r])
      ).values()
    );
    if (matched.length === 0) return project;

    for (const repo of matched)
      coveredBy.set(repo.key, [...(coveredBy.get(repo.key) ?? []), project.id]);
    const flags = orderFlags(matched.flatMap((r) => r.flags));
    const pillars = Array.from(new Set(matched.flatMap((r) => r.pillars)));
    const pillarNames = pillars.map((id) => scan.pillars.find((p) => p.id === id)?.name ?? id);
    report.flagged.push({
      id: project.id,
      name: project.name,
      flags,
      repos: matched.map((r) => r.key)
    });

    return {
      ...project,
      project_types: Array.from(new Set([...project.project_types, ...flags])),
      tags: Array.from(new Set([...project.tags, "ohs", ...pillars.map(pillarTag)])),
      provenance: {
        ...provenanceOf(project),
        project_types: [
          ...(provenanceOf(project).project_types ?? []),
          {
            source: OHS_SOURCE,
            retrieved_at: scan.generated_at,
            confidence: 0.9,
            kind: "inferred" as const,
            note:
              `Repositories hosted by the Open Health Stack Software Foundation: ${describeRepos(
                matched.map((r) => r.key),
                scan
              )}.` + (pillarNames.length ? ` Pillar: ${pillarNames.join(", ")}.` : "")
          }
        ]
      }
    };
  });

  const added: Project[] = [];
  const takenIds = new Set(flagged.map((p) => p.id));
  const uniqueId = (name: string): string => {
    const slug = slugify(name);
    const stem = slug.startsWith("ohs-") ? slug : `ohs-${slug}`;
    let id = stem;
    for (let n = 2; takenIds.has(id); n += 1) id = `${stem}-${n}`;
    takenIds.add(id);
    return id;
  };

  for (const tool of scan.tools) {
    const covered = tool.repos.flatMap((key) => coveredBy.get(key) ?? []);
    const toolRepos = tool.repos
      .map((key) => repoByKey.get(key))
      .filter((r): r is OhsRepo => Boolean(r));
    let note = "";
    if (tool.repos.length === 0) note = "No code linked from the card.";
    else if (covered.length) note = "Covered by an existing Atlas project.";
    else if (!config.add_missing) note = "Not in the Atlas; add_missing is off.";

    if (tool.repos.length > 0 && covered.length === 0 && config.add_missing) {
      const flags = orderFlags(["OHS", ...toolRepos.flatMap((r) => r.flags)]);
      const name = displayName(tool, scan);
      const project = newProject({
        id: uniqueId(tool.name),
        name,
        description: tool.description || toolRepos[0]?.description || "",
        kind: tool.kind,
        status: tool.status,
        pillar: tool.pillar,
        projectPage: tool.section
          ? `${config.projects_page}#${tool.section}`
          : config.projects_page,
        repos: toolRepos,
        flags,
        scan,
        note:
          `Tool card "${tool.name}" on ${config.projects_page}` +
          (tool.status ? ` (status: ${tool.status})` : "") +
          "."
      });
      added.push(project);
      for (const key of tool.repos) coveredBy.set(key, [project.id]);
      note = "Added from the foundation's projects page.";
    }

    report.tools.push({
      tool: tool.name,
      pillar: tool.pillar,
      covered_by: Array.from(new Set(tool.repos.flatMap((key) => coveredBy.get(key) ?? []))),
      note
    });
  }

  // AI Commons code that no card links yet: add each repository so the AIC flag has a home.
  for (const repo of scan.repos) {
    if (!repo.flags.includes("AIC") || coveredBy.has(repo.key) || !config.add_missing) continue;
    const project = newProject({
      id: uniqueId(repo.key.split("/")[1]),
      name: repo.full_name.split("/")[1],
      description: repo.description,
      kind: "",
      status: repo.archived ? "Archived" : "",
      pillar:
        repo.pillars.find((id) => scan.pillars.find((p) => p.id === id)?.flags.includes("AIC")) ??
        "",
      projectPage: "",
      repos: [repo],
      flags: repo.flags,
      scan,
      note: `Repository ${repo.key} in the foundation's GitHub organisation, in the AI Commons pillar by its topics (${repo.topics.join(", ")}).`
    });
    added.push(project);
    coveredBy.set(repo.key, [project.id]);
  }

  report.added = added.map((p) => ({
    id: p.id,
    name: p.name,
    flags: p.project_types,
    repos: p.repository_urls.map((url) => repoKey(url) ?? url)
  }));
  report.repos_not_in_atlas = scan.repos.filter((r) => !coveredBy.has(r.key)).map((r) => r.key);

  const associated = [...report.flagged, ...report.added].map((entry) => entry.id);
  const organization = associated.length
    ? organizationSchema.parse({
        id: OHS_ORGANIZATION_ID,
        name: "Open Health Stack Software Foundation",
        type: "foundation",
        website: "https://ohs.foundation/",
        country: "Unknown",
        city: "",
        coordinates: null,
        associated_projects: associated,
        github_org: config.github_org,
        governance_role: "steward",
        provenance: {
          associated_projects: [
            {
              source: OHS_SOURCE,
              retrieved_at: scan.generated_at,
              confidence: 0.9,
              kind: "inferred",
              note: "Projects whose repositories the foundation hosts or lists on its projects page."
            }
          ]
        }
      })
    : null;

  return { projects: [...flagged, ...added], organization, report };
}

// ── Network ───────────────────────────────────────────────────────────────────

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  return headers;
}

async function fetchOrgRepos(config: OhsConfig): Promise<GhSearchPage[] | null> {
  const pages: GhSearchPage[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const url =
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`org:${config.github_org}`)}` +
      `&per_page=100&page=${page}`;
    const data = await fetchJsonWithCache<GhSearchPage>(url, {
      cacheKey: `ohs/github-org-${page}`,
      headers: githubHeaders(),
      timeoutMs: 30_000
    });
    if (!data) return pages.length ? pages : null;
    pages.push(data);
    if ((data.items?.length ?? 0) < 100) break;
  }
  return pages;
}

/** Ask GitHub where a repository lives now; null when it cannot say. */
async function resolveRepo(key: string): Promise<string | null> {
  const data = await fetchJsonWithCache<{ full_name?: string }>(
    `https://api.github.com/repos/${key}`,
    {
      cacheKey: `ohs/repos/${key.replace(/[^a-z0-9/_-]+/gi, "-")}`,
      headers: githubHeaders(),
      timeoutMs: 15_000
    }
  );
  return data?.full_name ? data.full_name.toLowerCase() : null;
}

/**
 * Run the scan. Falls back to the previous snapshot for any source that cannot be read, so a
 * failed request never removes flags. `atlasRepoUrls` lets the scan check whether an Atlas
 * repository with the same name as a foundation repository moved into the organisation.
 */
export async function scanOhsFoundation(
  options: {
    config?: OhsConfig;
    previous?: OhsScan | null;
    atlasRepoUrls?: string[];
    now?: string;
  } = {}
): Promise<OhsScan> {
  const config = options.config ?? (await loadOhsConfig());
  const previous = options.previous === undefined ? await loadPreviousScan() : options.previous;
  const now = options.now ?? new Date().toISOString();
  const org = config.github_org.toLowerCase();

  const html = await fetchTextWithCache(config.projects_page, {
    cacheKey: "ohs/projects-page",
    timeoutMs: 30_000
  });
  let tools = html ? parseProjectsPage(html, config) : [];
  let pageStatus: OhsSourceStatus["status"] = "fetched";
  if (tools.filter((t) => t.repos.length || t.topic).length === 0) {
    console.warn(
      "[ingest-ohs] No tools with code found on the projects page (layout change or fetch failure)."
    );
    tools = previous?.tools ?? [];
    pageStatus = previous ? "previous" : "unavailable";
  }

  const pages = await fetchOrgRepos(config);
  let repos = pages ? parseOrgRepos(pages, config) : [];
  let githubStatus: OhsSourceStatus["status"] = "fetched";
  if (repos.length === 0) {
    console.warn("[ingest-ohs] Could not list the GitHub organisation; using the previous scan.");
    repos = (previous?.repos ?? []).filter((r) => r.key.startsWith(`${org}/`) && r.url);
    githubStatus = previous ? "previous" : "unavailable";
  }

  // Aliases: configured moves, earlier answers, then GitHub for anything still unknown.
  const aliases: Record<string, string> = { ...(previous?.aliases ?? {}), ...config.aliases };
  const orgKeys = new Set(repos.map((r) => r.key));
  const orgNames = new Set(repos.map((r) => r.key.split("/")[1]));
  const candidates = new Set<string>();
  for (const tool of tools)
    for (const key of tool.repos) if (!orgKeys.has(key)) candidates.add(key);
  for (const url of options.atlasRepoUrls ?? []) {
    const key = repoKey(url);
    if (key && !key.startsWith(`${org}/`) && orgNames.has(key.split("/")[1])) candidates.add(key);
  }
  for (const key of candidates) {
    if (aliases[key]) continue;
    const resolved = await resolveRepo(key);
    if (resolved && resolved !== key && resolved.startsWith(`${org}/`)) aliases[key] = resolved;
  }

  return buildOhsScan({
    config,
    tools,
    repos,
    aliases,
    generatedAt: now,
    sources: {
      projects_page: { url: config.projects_page, retrieved_at: now, status: pageStatus },
      github: {
        url: `https://github.com/${config.github_org}`,
        retrieved_at: now,
        status: githubStatus
      }
    }
  });
}

// ── Dataset helpers ───────────────────────────────────────────────────────────

/**
 * Put the foundation's organisation record in the list. A record an earlier scan made is
 * replaced; a curated record with the same id keeps its fields and gains the scan's projects.
 */
export function withOhsOrganization(
  organizations: Organization[],
  organization: Organization | null
): Organization[] {
  const existing = organizations.find((o) => o.id === OHS_ORGANIZATION_ID);
  const madeByScan =
    existing &&
    ((existing.provenance ?? {}) as Record<string, ProvenanceEntry[]>).associated_projects?.[0]
      ?.source === OHS_SOURCE;
  const others = organizations.filter((o) => o.id !== OHS_ORGANIZATION_ID);
  if (!organization) return madeByScan || !existing ? others : organizations;
  if (!existing || madeByScan) return [...others, organization];
  return organizations.map((o) =>
    o.id === OHS_ORGANIZATION_ID
      ? {
          ...o,
          associated_projects: Array.from(
            new Set([...o.associated_projects, ...organization.associated_projects])
          )
        }
      : o
  );
}

/** Drop organisation references to scan-added projects that are no longer in the list. */
export function pruneAssociations(
  organizations: Organization[],
  projects: Project[]
): Organization[] {
  const ids = new Set(projects.map((p) => p.id));
  return organizations.map((o) => ({
    ...o,
    associated_projects: o.associated_projects.filter((id) => ids.has(id) || !id.startsWith("ohs-"))
  }));
}

/** One-line summary of a scan for logs. */
export function summarizeScan(scan: OhsScan): string {
  const report = scan.atlas;
  const sources = `page ${scan.sources.projects_page.status}, GitHub ${scan.sources.github.status}`;
  if (!report) return `${scan.tools.length} tools, ${scan.repos.length} repositories (${sources})`;
  const all = [...report.flagged, ...report.added];
  const count = (flag: string) => all.filter((entry) => entry.flags.includes(flag)).length;
  return (
    `${scan.tools.length} tools, ${scan.repos.length} repositories (${sources}); ` +
    `${report.flagged.length} existing projects flagged, ${report.added.length} added; ` +
    `${count("OHS")} OHS and ${count("AIC")} AIC in all; ` +
    `${report.repos_not_in_atlas.length} repositories not in the Atlas`
  );
}
