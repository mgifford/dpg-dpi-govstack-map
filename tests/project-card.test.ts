import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import ProjectCard from "../src/components/ProjectCard.astro";
import { projectSchema } from "../src/lib/schema";

// ARIA 1.2 does not allow a name on these elements unless they have a role that takes one.
const UNNAMED_TAG = /<(?:div|span|p|strong|em|b|i|small|code|pre|dt|dd|caption)(?=\s)/g;

/** The end of the tag that starts at `start`. A ">" inside quotes or braces does not close it. */
function tagEnd(source: string, start: number): number {
  let quote = "";
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (character === quote) quote = "";
    } else if (`"'\``.includes(character)) quote = character;
    else if (character === "{") depth += 1;
    else if (character === "}") depth -= 1;
    else if (character === ">" && depth === 0) return index + 1;
  }
  return source.length;
}

/** Opening tags of generic elements that have an aria-label or aria-labelledby but no role. */
function prohibitedNames(source: string): string[] {
  return [...source.matchAll(UNNAMED_TAG)]
    .map(({ index }) => source.slice(index, tagEnd(source, index)))
    .filter((tag) => /\saria-label(?:ledby)?=/.test(tag) && !/\srole=/.test(tag));
}

const render = async (overrides: Record<string, unknown>) => {
  const container = await AstroContainer.create();
  const html = await container.renderToString(ProjectCard, {
    props: {
      project: projectSchema.parse({
        id: "test",
        name: "Test Project",
        description: "A description",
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
        interoperability_frameworks: [],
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
        last_updated: "2026-12-07T09:07:03.230Z",
        ...overrides
      })
    }
  });
  return { html, text: html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ") };
};

describe("ProjectCard", () => {
  it("shows what each value is as text, not only in an aria-label", async () => {
    const { html, text } = await render({
      deployment_countries: ["Kenya"],
      standards_alignment: ["FHIR", "HL7"],
      govstack_building_blocks: ["Identity"]
    });
    expect(text).toContain("1 country declared");
    expect(text).toContain("Contributors: Not measured");
    expect(text).toContain("Releases: Not measured");
    expect(text).toContain("Standards: FHIR · HL7");
    expect(text).toContain("GovStack building blocks: Identity");
    expect(prohibitedNames(html)).toEqual([]);
  });
});

describe("accessible names", () => {
  it("finds a name on an element that cannot have one", () => {
    expect(prohibitedNames('<div class="a" aria-label="Summary">')).toHaveLength(1);
    expect(prohibitedNames("<p\n  title={a > b}\n  aria-label={`x ${y}`}\n>")).toHaveLength(1);
    expect(prohibitedNames('<div style={{ a: "}" }} aria-label="Nested">')).toHaveLength(1);
    expect(prohibitedNames('<div role="group" aria-label="Scores">')).toEqual([]);
    expect(prohibitedNames('<p>text</p><nav aria-label="Main">')).toEqual([]);
  });

  it("are not put on generic elements anywhere in the site source", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).filter((file) =>
      file.endsWith(".astro")
    );
    expect(files.length).toBeGreaterThan(10);
    const found = files.flatMap((file) =>
      prohibitedNames(readFileSync(join("src", file), "utf8")).map((tag) => `${file}: ${tag}`)
    );
    expect(found).toEqual([]);
  });
});
