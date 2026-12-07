import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

// The site is served under a base path, so the base URL must end in "/" for
// routes to resolve beneath it.
const rawBaseUrl = process.env.AUDIT_BASE_URL || "http://127.0.0.1:4321/dpg-dpi-govstack-map/";
const baseUrl = rawBaseUrl.endsWith("/") ? rawBaseUrl : `${rawBaseUrl}/`;

const routes = [
  "/",
  "/projects/",
  // A project with a scored Community Health label.
  "/projects/chamilo/",
  // A project whose repository could not be read, so its label is unscored.
  "/projects/mosip/",
  "/organizations/",
  "/compare/",
  "/map/",
  "/graph/",
  "/deployments/",
  "/standards/",
  "/methodology/",
  "/accessibility/"
];

// The site follows prefers-color-scheme, so check every page in both.
const colorSchemes = ["light", "dark"];

const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-setuid-sandbox"] });
let failed = false;

for (const colorScheme of colorSchemes) {
  const context = await browser.newContext({ colorScheme });
  const page = await context.newPage();

  for (const route of routes) {
    // Routes are written from the site root. Drop the leading "/" so they
    // resolve under the base path instead of replacing it.
    const url = new URL(route.replace(/^\//, ""), baseUrl).toString();
    const label = `${route} (${colorScheme})`;

    const response = await page.goto(url, { waitUntil: "networkidle" });
    if (!response || !response.ok()) {
      failed = true;
      const status = response ? `HTTP ${response.status()}` : "no response";
      console.error(`\n[axe] ${label} — ${status} for ${url}; page not audited`);
      continue;
    }

    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
      .analyze();

    if (results.violations.length > 0) {
      failed = true;
      console.error(`\n[axe] ${label} — ${results.violations.length} violation(s)`);
      for (const violation of results.violations) {
        console.error(`- ${violation.id}: ${violation.help}`);
        for (const node of violation.nodes.slice(0, 3)) {
          console.error(`  target: ${node.target.join(", ")}`);
        }
      }
    } else {
      console.log(`[axe] ${label} — ok`);
    }
  }

  await context.close();
}

await browser.close();

if (failed) {
  process.exit(1);
}
