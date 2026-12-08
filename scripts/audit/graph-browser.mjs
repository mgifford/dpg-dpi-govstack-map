import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const baseUrl = process.env.AUDIT_BASE_URL || "http://127.0.0.1:4321/dpg-dpi-govstack-map/";
const url = new URL("graph/", baseUrl).toString();
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-setuid-sandbox"] });
const context = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  colorScheme: "light"
});
const page = await context.newPage();
let failed = false;

const check = (name, ok, detail) => {
  console.log(`${ok ? "✓" : "✗"} ${name} — ${detail}`);
  if (!ok) failed = true;
};

try {
  await page.goto(url, { waitUntil: "networkidle" });
  const data = await page.evaluate(() =>
    JSON.parse(document.getElementById("graph-data")?.textContent ?? '{"nodes":[],"edges":[]}')
  );
  const api = await page.evaluate(async (apiUrl) => {
    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error(`graph-v2 HTTP ${response.status}`);
    return response.json();
  }, new URL("api/graph-v2.json", baseUrl).toString());
  const isolateCount = await page.locator("#isolate-list li").count();
  const rowCount = await page.locator("#recorded-relationships tbody tr").count();

  check(
    "Graph uses only connected entities",
    data.nodes.length === api.stats.visibleNodes && data.nodes.length > 0,
    `${data.nodes.length} page / ${api.stats.visibleNodes} visible API nodes`
  );
  const backgroundBefore = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor
  );
  await page.locator("#theme-toggle").click();
  await page.waitForTimeout(150);
  const backgroundAfter = await page.evaluate(
    () => getComputedStyle(document.body).backgroundColor
  );
  check(
    "Theme toggle changes the page colours",
    backgroundBefore !== backgroundAfter,
    `${backgroundBefore} → ${backgroundAfter}`
  );
  await page.locator("#theme-toggle").click();
  await page.waitForTimeout(150);
  check("Recorded edges are exposed", data.edges.length > 0, `${data.edges.length} edges`);
  check("List view renders every edge", rowCount === data.edges.length, `${rowCount} rows`);
  check("Unmapped entities are listed separately", isolateCount > 0, `${isolateCount} isolates`);
  check(
    "Page and graph-v2 use the same edges",
    api.edges.length === data.edges.length &&
      api.edges.every((edge) => data.edges.some((pageEdge) => pageEdge.id === edge.id)),
    `${data.edges.length} page / ${api.edges.length} API`
  );
  check(
    "graph-v2 includes standards",
    api.nodes.some((node) => node.kind === "standard"),
    `${api.nodes.filter((node) => node.kind === "standard").length} standards`
  );
  const metadataCount = Number(
    (await page.locator("#metadata-links").getAttribute("data-metadata-edges")) ?? "0"
  );
  check(
    "Page metadata count matches graph-v2",
    metadataCount === api.metadata_edges.length,
    `${metadataCount} page / ${api.metadata_edges.length} API`
  );
  check(
    "Metadata links are a separate layer",
    api.metadata_edges.every((edge) => edge.layer === "metadata") &&
      api.edges.every((edge) => !edge.id.startsWith("meta:")),
    `${api.edges.length} recorded / ${api.metadata_edges.length} metadata`
  );

  await page.locator("#atlas-graph").focus();
  await page.keyboard.press("Tab");
  const active = await page.evaluate(() => ({
    tag: document.activeElement?.tagName,
    text: (document.activeElement?.textContent ?? "").trim(),
    href: document.activeElement?.getAttribute("href")
  }));
  check(
    "Tab leaves the graph",
    active.tag === "A" && active.href === "#graph-list-view",
    `${active.tag} ${active.href ?? ""} ${active.text.slice(0, 40)}`
  );

  await page.locator("#tab-graph-list").click();
  await page.waitForTimeout(100);
  const listVisible = await page.locator("#graph-list-panel").isVisible();
  const focused = await page.evaluate(() => document.activeElement?.id);
  check(
    "List tab shows and focuses the list",
    listVisible && focused === "graph-list-heading",
    focused
  );

  await page.locator("[data-show-list]").first().click();
  check(
    "Skip link shows the list",
    await page.locator("#graph-list-panel").isVisible(),
    "list panel"
  );

  await page.locator("#needs-research summary").click();
  await page.locator("#isolate-search").fill("health");
  const filtered = await page.locator("#isolate-list li:visible").count();
  check(
    "Needs-research search filters without deleting records",
    filtered > 0 && filtered < isolateCount,
    `${filtered} of ${isolateCount} visible`
  );

  const axe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the graph page",
    axe.violations.length === 0,
    `${axe.violations.length} violations`
  );

  await page.locator("#tab-graph-visual").click();
  await page.waitForTimeout(150);
  await page.emulateMedia({ media: "print" });
  const printedList = await page.locator("#graph-list-panel").isVisible();
  check(
    "Printed graph keeps the relationship list",
    printedList,
    printedList ? "list panel visible in print" : "list panel hidden in print"
  );
  await page.emulateMedia({ media: "screen" });

  await page.goto(new URL("capabilities/", baseUrl).toString(), { waitUntil: "networkidle" });
  const capabilities = await page.evaluate(async (apiUrl) => {
    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error(`graph-capabilities HTTP ${response.status}`);
    return response.json();
  }, new URL("api/graph-capabilities.json", baseUrl).toString());
  const matrixRows = await page.locator("#capability-matrix tbody tr").count();
  const matrixColumns = await page.locator("#capability-matrix thead th").count();
  const unmappedCount = await page.locator("#unmapped-list li").count();
  check(
    "Capability matrix rows match the API",
    matrixRows === capabilities.matrix.rows.length && matrixRows > 0,
    `${matrixRows} rows / ${capabilities.matrix.rows.length} API`
  );
  check(
    "Capability matrix columns match the API",
    matrixColumns === capabilities.matrix.columns.length + 1,
    `${matrixColumns} columns including project`
  );
  check(
    "Unmapped projects are listed",
    unmappedCount === capabilities.stats.unmappedProjects,
    `${unmappedCount} listed / ${capabilities.stats.unmappedProjects} API`
  );
  await page.locator("#unmapped-search").fill("digital");
  const filteredUnmapped = await page.locator("#unmapped-list li:visible").count();
  check(
    "Unmapped search filters without deleting records",
    filteredUnmapped > 0 && filteredUnmapped < unmappedCount,
    `${filteredUnmapped} of ${unmappedCount} visible`
  );
  const identityLink = page.locator('a[href="#theme-identity"]').first();
  const identityCount = Number((await identityLink.textContent()) ?? "0");
  await identityLink.click();
  await page.waitForTimeout(200);
  const identityOpen = await page.locator("#theme-identity").evaluate((element) => element.open);
  const identityProjects = await page.locator("#theme-identity ul").first().locator("li").count();
  check(
    "Theme counts link to a membership list",
    identityCount === capabilities.counts.identity.projects &&
      identityOpen &&
      identityProjects === identityCount,
    `${identityCount} link / ${identityProjects} listed / details ${identityOpen}`
  );
  const capabilitiesAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the capabilities page",
    capabilitiesAxe.violations.length === 0,
    `${capabilitiesAxe.violations.length} violations`
  );

  await page.goto(new URL("projects/chamilo/", baseUrl).toString(), { waitUntil: "networkidle" });
  const healthHeadings = await page.locator("h2, h3").allTextContents();
  const headlineRows = await page
    .locator(".health-label__table")
    .first()
    .locator("tbody tr")
    .count();
  const legacyDetails = await page.locator(".health-label__legacy").count();
  const oldHeadlineSection = await page
    .locator("h3", { hasText: "Headline counts at this snapshot" })
    .count();
  const adoptionHeading = await page.locator("#adoption-heading").count();
  check(
    "Community Health is one consolidated section",
    headlineRows === 5 &&
      legacyDetails === 1 &&
      oldHeadlineSection === 0 &&
      adoptionHeading === 1 &&
      healthHeadings.filter((heading) => heading.trim() === "Community Health").length === 1,
    `${headlineRows} headline rows / legacy details ${legacyDetails} / old section ${oldHeadlineSection}`
  );
  const healthAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the consolidated health section",
    healthAxe.violations.length === 0,
    `${healthAxe.violations.length} violations`
  );

  await page.goto(new URL("deployments/", baseUrl).toString(), { waitUntil: "networkidle" });
  const deployments = await page.evaluate(async (apiUrl) => {
    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error(`deployments HTTP ${response.status}`);
    return response.json();
  }, new URL("api/deployments.json", baseUrl).toString());
  const projects = await page.evaluate(async (apiUrl) => {
    const response = await fetch(apiUrl);
    if (!response.ok) throw new Error(`projects HTTP ${response.status}`);
    return response.json();
  }, new URL("api/projects.json", baseUrl).toString());
  const deploymentRows = await page.locator("table").first().locator("tbody tr").count();
  const headers = await page.locator("table").first().locator("thead th").allTextContents();
  const coverageExpected = projects.projects.filter(
    (project) => (project.deployment_countries ?? []).length > 0
  ).length;
  const coverageSummary = await page.locator("details summary").first().textContent();
  await page.locator("details summary").first().click();
  const coverageRows = await page.locator("details table tbody tr").count();
  check(
    "Deployments table puts the project first",
    headers[0]?.trim() === "Project" && headers[1]?.trim() === "Country",
    headers.slice(0, 2).join(", ")
  );
  check(
    "Recorded deployment rows match the API",
    deploymentRows === deployments.count && deploymentRows > 0,
    `${deploymentRows} rows / ${deployments.count} API`
  );
  check(
    "Deployment coverage lists every project with countries",
    coverageSummary?.includes(String(coverageExpected)) && coverageRows === coverageExpected,
    `${coverageRows} rows / ${coverageExpected} projects`
  );
  const deploymentsAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the deployments page",
    deploymentsAxe.violations.length === 0,
    `${deploymentsAxe.violations.length} violations`
  );

  await page.goto(new URL("technologies/", baseUrl).toString(), { waitUntil: "networkidle" });
  const technologyRows = await page.locator("#technology-table tbody tr").count();
  const technologyEmpty = await page.locator("#empty-heading").count();
  check(
    "Technologies page shows an index or an explicit collection gap",
    technologyRows > 0 || technologyEmpty === 1,
    `${technologyRows} rows / empty state ${technologyEmpty}`
  );
  if (technologyRows > 0) {
    const firstName =
      (await page.locator("#technology-table tbody tr th a").first().textContent())?.trim() ?? "";
    await page.locator("#technology-search").fill(firstName);
    const filtered = await page.locator("#technology-table tbody tr:visible").count();
    check(
      "Technology search filters without deleting rows",
      filtered > 0 && filtered <= technologyRows,
      `${filtered} of ${technologyRows} visible`
    );
    await page.locator("#technology-search").fill("");
  }
  const technologiesAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the technologies page",
    technologiesAxe.violations.length === 0,
    `${technologiesAxe.violations.length} violations`
  );

  await page.goto(new URL("technologies/similarity/", baseUrl).toString(), {
    waitUntil: "networkidle"
  });
  const similarityRows = await page.locator("table tbody tr").count();
  const similarityEmpty = await page.locator("#empty-heading").count();
  check(
    "Project similarity shows pairs or an explicit collection gap",
    similarityRows > 0 || similarityEmpty === 1,
    `${similarityRows} rows / empty state ${similarityEmpty}`
  );
  const similarityAxe = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"])
    .analyze();
  check(
    "Axe has no violations on the project similarity page",
    similarityAxe.violations.length === 0,
    `${similarityAxe.violations.length} violations`
  );
} catch (error) {
  failed = true;
  console.error(`[graph-browser] ${error.message}`);
} finally {
  await context.close();
  await browser.close();
}

if (failed) process.exit(1);
