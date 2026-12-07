import { describe, it, expect } from "vitest";
import {
  applyOhsScan,
  buildOhsScan,
  collectionTopic,
  decodeEntities,
  parseOhsConfig,
  parseOrgRepos,
  parseProjectsPage,
  repoKey,
  withOhsOrganization,
  OHS_ORGANIZATION_ID,
  type GhSearchPage,
  type OhsScan
} from "../scripts/ingest-ohs";
import { organizationSchema, projectSchema, type Project } from "../src/lib/schema";

// A small page with the structure of https://ohs.foundation/projects (attributes quoted,
// unquoted and single-quoted, as on the live page). Names and text are invented.
const PAGE = `<!doctype html><main>
<section class=page-hero><h1>Three pillars. Many building blocks.</h1></section>
<section id=core class=wrap><div class="pillar-band core"><span class="tag core">Pillar 01 · FHIR Foundations · Active</span>
  <a href="https://github.com/orgs/example-health/repositories?q=topic:core-pillar">View collection</a></div>
  <div class=proj-grid>
  <article class="card hover proj"><div class=proj-top><span class="icon-chip core" aria-hidden=true><svg><path d="M1"/></svg></span><span class="tag core">Core Library</span></div>
    <h3>core-model</h3><p>A data model for HL7&reg; FHIR&#174; &amp; friends.</p>
    <div class=proj-meta><span class="status active"><span class=dot></span> Active</span><span class=lang>Kotlin</span></div>
    <a href=https://github.com/example-health/core-model class="textlink repo">View repository</a></article>
  <article class="card hover proj"><div class=proj-top><span class="tag core">SDK</span></div>
    <h3>Multiplatform SDK</h3><p>The SDK.</p>
    <div class=proj-meta><span class="status active"><span class=dot></span> Active</span></div>
    <a href="https://github.com/orgs/example-health/repositories?q=topic:sdk-set" class="textlink repo">View repositories</a></article>
  <article class="card hover proj"><div class=proj-top><span class="tag core">SDK</span></div>
    <h3>Legacy Mobile SDK</h3><p>The older SDK.</p>
    <div class=proj-meta><span class="status maintenance"><span class=dot></span> Maintenance</span></div>
    <a href=https://github.com/example-health/legacy-sdk class="textlink repo">View repository</a></article>
  </div></section>
<section id=toolkit class=wrap><span class="tag toolkit">Pillar 02 · OHS Player · Active</span>
  <article class="card hover proj"><span class="tag toolkit">Mobile</span><h3>Reference Client App</h3><p>A client app.</p>
    <div class=proj-meta><span class="status active"><span class=dot></span> Active</span></div>
    <a href=https://github.com/example-health/old-client-name class="textlink repo">View repository</a></article>
</section>
<section id=ai class=wrap><span class="tag ai">Pillar 03 · AI Commons · Active</span>
  <article class="card hover proj"><span class="tag ai">Evals</span><h3>Evals &amp; Benchmarks</h3><p>Shared evals.</p>
    <div class=proj-meta><span class="status active"><span class=dot></span> Active</span></div>
    <a class='textlink repo' href='/community#get-involved'>Get involved</a></article>
  <article class="card hover proj"><span class="tag ai">Open call</span><h3>Propose an initiative</h3><p>Write to us.</p>
    <a class='textlink repo' href='mailto:someone@example.org'>Let's talk</a></article>
</section>
<section id=get-involved class=committees><h2>Get involved</h2></section>
</main>`;

const CONFIG = parseOhsConfig({
  projects_page: "https://example.org/projects",
  github_org: "example-health",
  pillars: [
    {
      id: "fhir-foundations",
      name: "FHIR Foundations",
      section: "core",
      topics: ["core-pillar", "sdk-set"],
      flags: ["OHS"]
    },
    {
      id: "ohs-player",
      name: "OHS Player",
      section: "toolkit",
      topics: ["player"],
      flags: ["OHS"]
    },
    {
      id: "ai-commons",
      name: "AI Commons",
      section: "ai",
      topics: ["ai-commons"],
      flags: ["OHS", "AIC"]
    }
  ],
  exclude_repos: [".github", "website"],
  aliases: {
    "OldOwner/legacy-sdk": "example-health/legacy-sdk",
    "example-health/old-client-name": "example-health/client"
  },
  add_missing: true
});

const repo = (name: string, topics: string[], extra: Record<string, unknown> = {}) => ({
  name,
  full_name: `example-health/${name}`,
  html_url: `https://github.com/example-health/${name}`,
  description: `${name} description`,
  license: { spdx_id: "Apache-2.0" },
  topics,
  archived: false,
  pushed_at: "2026-12-01T00:00:00Z",
  ...extra
});

const SEARCH: GhSearchPage[] = [
  {
    total_count: 9,
    items: [
      repo("core-model", ["core-pillar", "fhir", "sdk-set"]),
      repo("sdk-engine", ["sdk-set", "fhir"]),
      repo("sdk-forms", ["sdk-set"]),
      repo("legacy-sdk", ["core-pillar"]),
      repo("client", ["player"]),
      repo("labs", ["ai-commons"], { description: "Quick AI experiments" }),
      repo("notes", []),
      repo("website", [], { license: { spdx_id: "NOASSERTION" } }),
      repo(".github", []),
      { ...repo("someones-fork", []), fork: true }
    ]
  }
];

const NOW = "2026-12-06T00:00:00.000Z";

function scan(): OhsScan {
  return buildOhsScan({
    config: CONFIG,
    tools: parseProjectsPage(PAGE, CONFIG),
    repos: parseOrgRepos(SEARCH, CONFIG),
    aliases: CONFIG.aliases,
    generatedAt: NOW,
    sources: {
      projects_page: { url: CONFIG.projects_page, retrieved_at: NOW, status: "fetched" },
      github: { url: "https://github.com/example-health", retrieved_at: NOW, status: "fetched" }
    }
  });
}

const makeProject = (overrides: Partial<Project>): Project =>
  projectSchema.parse({
    id: "test",
    name: "Test Project",
    description: "A description",
    category: "Open Software",
    project_type: "DPG",
    repository_urls: [],
    licenses: ["Apache-2.0"],
    maturity_level: "mature",
    sustainability_score: 50,
    activity_score: 50,
    ecosystem_score: 50,
    accessibility_score: 0,
    community_health: {
      commits_last_12_months: 0,
      contributors_last_12_months: 0,
      issue_closure_rate: 0,
      median_issue_response_hours: 0,
      releases_last_12_months: 0,
      contributor_diversity_index: 0,
      governance_maturity: 0,
      documentation_quality: 0,
      onboarding_quality: 0,
      dependency_freshness: 0,
      security_advisories_open: 0,
      openssf_scorecard: null
    },
    provenance: {},
    last_updated: NOW,
    ...overrides
  });

const DPG_SUITE = makeProject({
  id: "legacy-suite",
  name: "Legacy Suite",
  repository_urls: ["https://github.com/OldOwner/legacy-sdk", "https://github.com/other/unrelated"]
});
const UNRELATED = makeProject({
  id: "unrelated",
  repository_urls: ["https://github.com/other/notes"]
});

// ── Parsing ───────────────────────────────────────────────────────────────────

describe("repoKey and collectionTopic", () => {
  it("normalises GitHub repository URLs to owner/name in lower case", () => {
    expect(repoKey("https://github.com/Google/Android-FHIR")).toBe("google/android-fhir");
    expect(repoKey("https://github.com/google/android-fhir.git")).toBe("google/android-fhir");
    expect(repoKey("https://github.com/google/android-fhir/tree/main/engine")).toBe(
      "google/android-fhir"
    );
  });

  it("returns null for other hosts and organisation pages", () => {
    expect(repoKey("https://gitlab.com/a/b")).toBeNull();
    expect(repoKey("https://github.com/orgs/example-health/repositories?q=topic:x")).toBeNull();
    expect(repoKey("not a url")).toBeNull();
  });

  it("reads the topic of an organisation collection link", () => {
    expect(collectionTopic("https://github.com/orgs/x/repositories?q=topic:kmp-fhir-sdk")).toBe(
      "kmp-fhir-sdk"
    );
    expect(collectionTopic("https://github.com/x/y")).toBe("");
  });

  it("decodes named and numeric entities", () => {
    expect(decodeEntities("HL7&reg; FHIR&#174; &amp; &#x2014;")).toBe("HL7® FHIR® & —");
  });
});

describe("parseProjectsPage", () => {
  const tools = parseProjectsPage(PAGE, CONFIG);

  it("reads one tool per card, with its pillar from the section heading", () => {
    expect(tools.map((t) => [t.name, t.pillar])).toEqual([
      ["core-model", "fhir-foundations"],
      ["Multiplatform SDK", "fhir-foundations"],
      ["Legacy Mobile SDK", "fhir-foundations"],
      ["Reference Client App", "ohs-player"],
      ["Evals & Benchmarks", "ai-commons"]
    ]);
  });

  it("reads kind, status, language and text without markup", () => {
    const [model] = tools;
    expect(model.kind).toBe("Core Library");
    expect(model.status).toBe("Active");
    expect(model.language).toBe("Kotlin");
    expect(model.description).toBe("A data model for HL7® FHIR® & friends.");
    expect(model.repos).toEqual(["example-health/core-model"]);
  });

  it("keeps a topic collection link as a topic, and a page link without code", () => {
    expect(tools[1].topic).toBe("sdk-set");
    expect(tools[1].repos).toEqual([]);
    expect(tools[4].link).toBe("https://example.org/community#get-involved");
    expect(tools[4].repos).toEqual([]);
  });

  it("skips cards that only offer a contact address", () => {
    expect(tools.some((t) => t.name === "Propose an initiative")).toBe(false);
    expect(JSON.stringify(tools)).not.toContain("mailto:");
  });

  it("finds nothing on a page without pillar sections", () => {
    expect(parseProjectsPage("<html><body><p>Moved</p></body></html>", CONFIG)).toEqual([]);
  });
});

describe("parseOrgRepos", () => {
  const repos = parseOrgRepos(SEARCH, CONFIG);

  it("keeps the organisation's own repositories, minus exclusions and forks", () => {
    expect(repos.map((r) => r.key)).toEqual([
      "example-health/client",
      "example-health/core-model",
      "example-health/labs",
      "example-health/legacy-sdk",
      "example-health/notes",
      "example-health/sdk-engine",
      "example-health/sdk-forms"
    ]);
  });
});

// ── Scan ──────────────────────────────────────────────────────────────────────

describe("buildOhsScan", () => {
  const result = scan();
  const byKey = new Map(result.repos.map((r) => [r.key, r]));

  it("gives a topic card the topic's repositories, minus those with their own card", () => {
    const sdk = result.tools.find((t) => t.name === "Multiplatform SDK")!;
    expect(sdk.repos).toEqual(["example-health/sdk-engine", "example-health/sdk-forms"]);
  });

  it("follows a rename recorded in aliases", () => {
    const client = result.tools.find((t) => t.name === "Reference Client App")!;
    expect(client.repos).toEqual(["example-health/client"]);
  });

  it("flags every organisation repository OHS, and AI Commons repositories AIC too", () => {
    expect(byKey.get("example-health/labs")!.flags).toEqual(["OHS", "AIC"]);
    expect(byKey.get("example-health/labs")!.pillars).toEqual(["ai-commons"]);
    expect(byKey.get("example-health/core-model")!.flags).toEqual(["OHS"]);
    expect(byKey.get("example-health/notes")!.flags).toEqual(["OHS"]);
    expect(byKey.get("example-health/notes")!.pillars).toEqual([]);
  });

  it("applies a manual pillar override", () => {
    const config = { ...CONFIG, pillar_overrides: { notes: "ai-commons" } };
    const withOverride = buildOhsScan({
      ...result,
      config,
      tools: result.tools,
      repos: parseOrgRepos(SEARCH, config),
      aliases: CONFIG.aliases,
      generatedAt: NOW
    });
    expect(withOverride.repos.find((r) => r.key === "example-health/notes")!.flags).toEqual([
      "OHS",
      "AIC"
    ]);
  });
});

// ── Applying to the Atlas ─────────────────────────────────────────────────────

describe("applyOhsScan", () => {
  const result = applyOhsScan([DPG_SUITE, UNRELATED], scan(), CONFIG);
  const byId = new Map(result.projects.map((p) => [p.id, p]));

  it("flags an existing DPG whose repository moved into the organisation, keeping DPG primary", () => {
    const suite = byId.get("legacy-suite")!;
    expect(suite.project_type).toBe("DPG");
    expect(suite.project_types).toEqual(["DPG", "OHS"]);
    expect(suite.tags).toContain("ohs-fhir-foundations");
    const entry = (suite.provenance.project_types as Array<{ note: string }>)[0];
    expect(entry.note).toContain("example-health/legacy-sdk (formerly oldowner/legacy-sdk)");
  });

  it("leaves projects without foundation repositories alone", () => {
    expect(byId.get("unrelated")).toEqual(UNRELATED);
  });

  it("does not add a tool an existing project already covers", () => {
    const legacy = result.report.tools.find((t) => t.tool === "Legacy Mobile SDK")!;
    expect(legacy.covered_by).toEqual(["legacy-suite"]);
    expect(
      result.projects.filter((p) => p.repository_urls.some((u) => u.endsWith("/legacy-sdk")))
    ).toHaveLength(1);
  });

  it("adds the other tools with code, and AI Commons repositories, as valid projects", () => {
    expect(result.report.added.map((a) => [a.id, a.flags])).toEqual([
      ["ohs-core-model", ["OHS"]],
      ["ohs-multiplatform-sdk", ["OHS"]],
      ["ohs-reference-client-app", ["OHS"]],
      ["ohs-labs", ["OHS", "AIC"]]
    ]);
    for (const added of result.report.added) {
      const project = byId.get(added.id)!;
      expect(() => projectSchema.parse(project)).not.toThrow();
      expect(project.project_type).toBe("OHS");
      expect(project.steward_organizations).toEqual([OHS_ORGANIZATION_ID]);
    }
    expect(byId.get("ohs-reference-client-app")!.name).toBe("Reference Client App (OHS Player)");
    expect(byId.get("ohs-core-model")!.standards_alignment).toEqual(["FHIR"]);
  });

  it("writes subcategories in the Atlas's lower case, and none for a repository without a card", () => {
    for (const added of result.report.added) {
      const { subcategory, subcategories } = byId.get(added.id)!;
      expect(subcategory).toBe(subcategory.toLowerCase());
      expect(subcategories).toEqual(subcategory ? [subcategory] : []);
    }
    expect(byId.get("ohs-labs")!.subcategory).toBe("");
  });

  it("notes cards without code instead of adding them", () => {
    const evals = result.report.tools.find((t) => t.tool === "Evals & Benchmarks")!;
    expect(evals.note).toBe("No code linked from the card.");
    expect(evals.covered_by).toEqual([]);
  });

  it("lists organisation repositories that no project covers", () => {
    expect(result.report.repos_not_in_atlas).toEqual(["example-health/notes"]);
  });

  it("gives the same result when applied again to its own output", () => {
    const again = applyOhsScan(result.projects, scan(), CONFIG);
    expect(again.projects).toEqual(result.projects);
    expect(again.report).toEqual(result.report);
  });

  it("removes flags it no longer finds", () => {
    const empty = { ...scan(), tools: [], repos: [] };
    const cleared = applyOhsScan(result.projects, empty, CONFIG);
    expect(cleared.projects.map((p) => p.id)).toEqual(["legacy-suite", "unrelated"]);
    expect(cleared.projects[0].project_types).toEqual(["DPG"]);
    expect(cleared.projects[0].provenance.project_types).toBeUndefined();
    expect(cleared.organization).toBeNull();
  });

  it("only flags when add_missing is off", () => {
    const flagOnly = applyOhsScan([DPG_SUITE], scan(), { ...CONFIG, add_missing: false });
    expect(flagOnly.projects.map((p) => p.id)).toEqual(["legacy-suite"]);
    expect(flagOnly.report.tools.find((t) => t.tool === "core-model")!.note).toBe(
      "Not in the Atlas; add_missing is off."
    );
  });

  it("builds the foundation's organisation record from flagged and added projects", () => {
    const org = organizationSchema.parse(result.organization);
    expect(org.id).toBe(OHS_ORGANIZATION_ID);
    expect(org.associated_projects).toEqual([
      "legacy-suite",
      "ohs-core-model",
      "ohs-multiplatform-sdk",
      "ohs-reference-client-app",
      "ohs-labs"
    ]);
  });
});

describe("withOhsOrganization", () => {
  const made = applyOhsScan([DPG_SUITE], scan(), CONFIG).organization!;

  it("replaces a record an earlier scan made", () => {
    const stale = { ...made, associated_projects: ["gone"] };
    expect(withOhsOrganization([stale], made)).toEqual([made]);
  });

  it("keeps a curated record and adds the scan's projects to it", () => {
    const curated = organizationSchema.parse({
      id: OHS_ORGANIZATION_ID,
      name: "Curated name",
      type: "foundation",
      country: "Unknown",
      coordinates: null,
      associated_projects: ["manual-project"],
      provenance: {}
    });
    const [merged] = withOhsOrganization([curated], made);
    expect(merged.name).toBe("Curated name");
    expect(merged.associated_projects).toEqual(["manual-project", ...made.associated_projects]);
  });
});
