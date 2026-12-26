import { readFile } from "node:fs/promises";
import path from "node:path";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { describe, expect, it } from "vitest";
import ProjectCard from "../src/components/ProjectCard.astro";
import ProjectPage from "../src/pages/projects/[id].astro";
import { incompleteDataNotice, repositoryCoverage } from "../src/lib/repository-coverage";
import { atlasDatasetSchema, type AtlasDataset, type Project } from "../src/lib/schema";

const listed = ["https://github.com/acme/app/", "https://github.com/acme/api", "https://acme.org"];
const collected = (...urls: string[]) => urls.map((url) => ({ url }));
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .replace(/ ([.,])/g, "$1");

describe("repositoryCoverage", () => {
  it("lists the GitHub repositories that were not collected", () => {
    const coverage = repositoryCoverage(
      { repository_urls: listed },
      collected("https://github.com/Acme/App")
    );
    expect(coverage).toMatchObject({ listed: 2, collected: 1 });
    expect(coverage.missing.map((repository) => repository.canonicalUrl)).toEqual([
      "https://github.com/acme/api"
    ]);
    expect(incompleteDataNotice(coverage)).toBe(
      "Incomplete data: 1 of 2 listed GitHub repositories collected"
    );
  });

  it("gives no notice when everything was collected, or nothing is listed", () => {
    const all = collected("https://github.com/acme/app", "https://github.com/acme/api");
    expect(incompleteDataNotice(repositoryCoverage({ repository_urls: listed }, all))).toBeNull();
    expect(incompleteDataNotice(repositoryCoverage({ repository_urls: [] }, []))).toBeNull();
  });
});

describe("incomplete data on the site", async () => {
  // The real dataset, with repository records removed, so the test does not depend on which
  // projects the latest monthly update managed to collect.
  const dataset: AtlasDataset = atlasDatasetSchema.parse(
    JSON.parse(await readFile(path.resolve("data/processed/atlas.json"), "utf8"))
  );
  const record = dataset.repositories.find((repository) => repository.platform === "github")!;
  const base = dataset.projects.find((project) => project.repository_urls.includes(record.url))!;
  const other = "https://github.com/acme/not-collected";
  const container = await AstroContainer.create();

  const renderPage = async (project: Project, repositories: AtlasDataset["repositories"]) =>
    text(
      await container.renderToString(ProjectPage, {
        props: { project, dataset: { ...dataset, repositories }, technicalProfile: null }
      })
    );

  it("says which repository the measurements describe when some are missing", async () => {
    const project = { ...base, repository_urls: [record.url, other] };
    const page = await renderPage(project, [record]);
    expect(page).toContain("Incomplete data: 1 of 2 listed GitHub repositories collected.");
    expect(page).toContain(
      `The measurements below describe ${record.url.replace("https://", "")} only.`
    );
    expect(page).toContain("github.com/acme/not-collected");
  });

  it("says that figures are not measurements when none was collected", async () => {
    const page = await renderPage({ ...base, repository_urls: [other] }, [record]);
    expect(page).toContain("Incomplete data: 0 of 1 listed GitHub repository collected.");
    expect(page).toContain("Any figures below are earlier estimates, not measurements.");
  });

  it("says nothing when every listed repository was collected", async () => {
    const page = await renderPage({ ...base, repository_urls: [record.url] }, [record]);
    expect(page).not.toContain("Incomplete data");
  });

  it("marks the project card", async () => {
    const card = async (repositories: AtlasDataset["repositories"]) =>
      text(
        await container.renderToString(ProjectCard, {
          props: { project: { ...base, repository_urls: [record.url] }, repositories }
        })
      );
    expect(await card([])).toContain("Incomplete data: 0 of 1 listed GitHub repository collected");
    expect(await card([record])).not.toContain("Incomplete data");
  });
});
