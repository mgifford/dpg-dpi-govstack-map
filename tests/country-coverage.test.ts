import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it, expect, beforeAll } from "vitest";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import {
  atlasDatasetSchema,
  deploymentSchema,
  projectSchema,
  type AtlasDataset,
  type Deployment,
  type Project
} from "../src/lib/schema";
import {
  DECLARED_COVERAGE_CAVEAT,
  declaredCoverageSource,
  DECLARED_COUNTRY_TOTAL_LABEL,
  declaredCountryCount,
  deploymentRecordPhrase
} from "../src/lib/country-coverage";
import ProjectPage from "../src/pages/projects/[id].astro";
import HomePage from "../src/pages/index.astro";
import DeclaredCoverageLeaders from "../src/components/DeclaredCoverageLeaders.astro";
import ProjectCard from "../src/components/ProjectCard.astro";

const declaredProvenance = {
  deployment_countries: [
    {
      source: "DPG API",
      retrieved_at: "2026-12-07T09:06:14.399Z",
      confidence: 0.75,
      kind: "declared" as const,
      note: "Deployment countries may be incomplete relative to actual public deployments."
    }
  ]
};

function project(id: string, name: string, countries: string[]): Project {
  return projectSchema.parse({
    id,
    name,
    description: `${name} is a fixture for declared country coverage.`,
    category: "DPG",
    project_type: "DPG",
    tags: [],
    website: "https://example.org",
    project_page: "",
    repository_urls: [],
    documentation_urls: [],
    licenses: ["MIT"],
    governance_model: "community",
    funding_model: "grant",
    standards_alignment: [],
    interoperability_frameworks: [],
    deployment_countries: countries,
    steward_organizations: [],
    maintainers: [],
    related_projects: [],
    sdgs: [],
    dpi_domains: [],
    maturity_level: "growing",
    sustainability_score: 50,
    activity_score: 50,
    ecosystem_score: 50,
    accessibility_score: 0,
    community_health: {
      commits_last_12_months: 120,
      contributors_last_12_months: 6,
      issue_closure_rate: null,
      median_issue_response_hours: 0,
      releases_last_12_months: 2,
      contributor_diversity_index: 0.5,
      governance_maturity: 40,
      documentation_quality: 40,
      onboarding_quality: 40,
      dependency_freshness: 40,
      security_advisories_open: null,
      openssf_scorecard: null
    },
    provenance: declaredProvenance,
    last_updated: "2026-12-07T09:07:03.230Z"
  });
}

function deployment(overrides: Partial<Deployment>): Deployment {
  return deploymentSchema.parse({
    country: "Kenya",
    government: "Fixture government",
    ministry: "Fixture ministry",
    project: "declared-with-pilot",
    deployment_type: "social protection pilot",
    implementation_partner: "Fixture partner",
    deployment_status: "pilot",
    confidence: 0.6,
    source: "fixture ecosystem report",
    ...overrides
  });
}

// Declared countries and no deployment records, like Nextcloud Server's 195 declared countries.
const declaredOnly = project("declared-only", "Declared Only", ["Ghana", "Kenya", "Peru"]);
// Declared countries plus one sourced pilot in one of them, like OpenSPP.
const declaredWithPilot = project("declared-with-pilot", "Declared With Pilot", [
  "Colombia",
  "Kenya",
  "Philippines"
]);
const pilot = deployment({});

const dataset: AtlasDataset = atlasDatasetSchema.parse({
  generated_at: "2026-12-07T09:09:30.752Z",
  version: "0.2.0",
  projects: [declaredOnly, declaredWithPilot],
  deployments: [pilot]
});

/** Visible text: tags removed, entities for quotes decoded, whitespace collapsed. */
function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** The markup from `start` (inclusive) to the first `end` after it. */
function slice(html: string, start: string, end: string): string {
  const from = html.indexOf(start);
  if (from === -1) return "";
  const to = html.indexOf(end, from + start.length);
  return html.slice(from, to === -1 ? undefined : to + end.length);
}

let container: AstroContainer;

async function renderProject(subject: Project): Promise<string> {
  return container.renderToString(ProjectPage, {
    props: { project: subject, dataset, technicalProfile: null },
    params: { id: subject.id }
  });
}

beforeAll(async () => {
  container = await AstroContainer.create();
});

describe("declared country coverage wording", () => {
  it("names sourced deployment records with their statuses", () => {
    expect(deploymentRecordPhrase([])).toBe("No sourced deployment records");
    expect(deploymentRecordPhrase([pilot])).toBe("1 sourced deployment record (pilot)");
    expect(
      deploymentRecordPhrase([
        deployment({ deployment_status: "active" }),
        deployment({ deployment_status: "pilot" }),
        deployment({ deployment_status: "active" })
      ])
    ).toBe("3 sourced deployment records (2 active, 1 pilot)");
    expect(
      deploymentRecordPhrase([
        deployment({ deployment_status: "active" }),
        deployment({ deployment_status: "active" })
      ])
    ).toBe("2 sourced deployment records (active)");
  });

  it("counts countries by ISO code, so spelling variants of a country count once", () => {
    expect(
      declaredCountryCount([
        { deployment_countries: ["Kenya", "Côte d'Ivoire"] },
        { deployment_countries: ["Kenya", "Côte d"] }
      ])
    ).toBe(2);
    expect(
      declaredCountryCount([
        { deployment_countries: ['"Eswatini (fmr. "Swaziland")"', "Myanmar (formerly Burma)"] },
        { deployment_countries: ['Eswatini (fmr. "Swaziland")', "Myanmar [Burma]", "Swaziland"] },
        {
          deployment_countries: [
            "Democratic Republic of the Congo",
            "Democratic Republic of the Congo [DRC]",
            "Congo (Congo-Brazzaville)"
          ]
        },
        { deployment_countries: ["Czechia (Czech Republic)", "Czech Republic"] }
      ])
    ).toBe(5);
  });

  it("counts a subdivision as its country and leaves out labels it cannot resolve", () => {
    expect(
      declaredCountryCount([
        { deployment_countries: ["Scotland"] },
        { deployment_countries: ["United Kingdom", "Ruritania"] }
      ])
    ).toBe(1);
    expect(declaredCountryCount([{ deployment_countries: ["Hong Kong", "China"] }])).toBe(2);
  });

  it("reads the source of the declared list from its provenance", () => {
    expect(declaredCoverageSource(declaredOnly)).toBe("DPG API");
    expect(declaredCoverageSource({ provenance: {} })).toBeNull();
  });
});

describe("project page: declared countries without deployment records", () => {
  let html: string;
  let details: string;

  beforeAll(async () => {
    html = await renderProject(declaredOnly);
    details = text(slice(html, ">Declared country coverage</dt>", "</dd>"));
  });

  it("labels the Details field as declared coverage, not deployment", () => {
    expect(html).toContain(">Declared country coverage</dt>");
    expect(html).not.toContain("Deployed in");
  });

  it("says the list is unverified and names its source", () => {
    expect(details).toContain(DECLARED_COVERAGE_CAVEAT);
    expect(details).toContain("Source: DPG API.");
    expect(details).toContain("Ghana, Kenya, Peru");
  });

  it("says there are no sourced deployment records and shows no records section", () => {
    expect(details).toContain("No sourced deployment records.");
    expect(html).not.toContain('id="deployments-heading"');
  });
});

describe("project page: declared countries plus a sourced pilot", () => {
  let html: string;
  let details: string;
  let records: string;

  beforeAll(async () => {
    html = await renderProject(declaredWithPilot);
    details = slice(html, ">Declared country coverage</dt>", "</dd>");
    records = slice(html, '<section aria-labelledby="deployments-heading"', "</section>");
  });

  it("keeps the whole declared list in Details and links to the records", () => {
    expect(text(details)).toContain("Colombia, Kenya, Philippines");
    expect(details).toMatch(
      /<a href="#deployments-heading"[^>]*>1 sourced deployment record \(pilot\)<\/a>/
    );
  });

  it("shows the pilot as its own record, with its status and source", () => {
    expect(records).toMatch(/<h2 id="deployments-heading"[^>]*>Deployment records<\/h2>/);
    const rows = slice(records, "<tbody", "</tbody>").match(/<tr[\s>]/g) ?? [];
    expect(rows).toHaveLength(1);
    const recordText = text(records);
    expect(recordText).toContain("Kenya");
    expect(recordText).toContain("pilot");
    expect(recordText).toContain("fixture ecosystem report");
  });

  it("does not turn declared countries into records", () => {
    const recordText = text(records);
    expect(recordText).not.toContain("Colombia");
    expect(recordText).not.toContain("Philippines");
    expect(recordText).not.toContain("Deployment countries may be incomplete");
  });
});

describe("homepage", () => {
  it("names the ranking as declared coverage and states records separately", async () => {
    const html = await container.renderToString(DeclaredCoverageLeaders, {
      props: { projects: [declaredOnly, declaredWithPilot], deployments: dataset.deployments }
    });
    const visible = text(html);

    expect(html).toMatch(/<h2 id="coverage-heading"[^>]*>Declared Country Coverage<\/h2>/);
    expect(visible).toContain("These lists are not verified");
    expect(visible).toContain("does not establish an active or government deployment");
    expect(html).toMatch(/href="[^"]*\/deployments\/"[^>]*>Deployments page<\/a>/);

    const cards = html.split('class="card leader-card"').slice(1).map(text);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toContain("3 countries listed");
    expect(cards[0]).toContain("Declared Only");
    expect(cards[0]).toContain("No sourced deployment records");
    expect(cards[1]).toContain("3 countries listed");
    expect(cards[1]).toContain("Declared With Pilot");
    expect(cards[1]).toContain("1 sourced deployment record (pilot)");
  });

  it("labels the country total as countries and territories and drops the old section name", async () => {
    // The page reads data/processed/atlas.json at build time.
    const html = await container.renderToString(HomePage);

    const atlas = atlasDatasetSchema.parse(
      JSON.parse(await readFile(path.resolve("data/processed/atlas.json"), "utf8"))
    );
    const total = declaredCountryCount(atlas.projects);

    expect(DECLARED_COUNTRY_TOTAL_LABEL).toBe("Countries and territories");
    expect(html).toMatch(
      new RegExp(
        `<span class="stat__value"[^>]*>${total}</span>\\s*<span class="stat__label"[^>]*>Countries and territories</span>`
      )
    );
    expect(html).not.toContain("Reported country labels");
    expect(html).toContain("Declared Country Coverage");
    expect(html).not.toContain("Deployment Leaders");
  });

  it("labels the project card's country count and list as declared", async () => {
    const visible = text(
      await container.renderToString(ProjectCard, { props: { project: declaredOnly } })
    );

    expect(visible).toContain("3 countries declared");
    expect(visible).toContain("Declared countries: Ghana, Kenya, Peru");
    expect(visible).not.toContain("known countries");
    expect(visible).not.toContain("Footprint");
  });
});
