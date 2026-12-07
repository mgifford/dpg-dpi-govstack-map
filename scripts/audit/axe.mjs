import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const baseUrl = process.env.AUDIT_BASE_URL || "http://127.0.0.1:4321/dpg-dpi-govstack-map/";

// Routes are relative to the Atlas base path, so `new URL("projects/", base)` keeps the base.
const routes = (
  process.env.AUDIT_ROUTES ??
  [
    "/",
    "/projects/",
    "/methodology/",
    "/compare/",
    "/sustainability/",
    "/projects/chamilo/",
    "/projects/drupal/",
    "/projects/mosip/",
    "/projects/cqube/",
    "/projects/advocacy-training-for-community-health-workers/"
  ].join(",")
)
  .split(",")
  .map((route) => route.trim())
  .filter(Boolean);

const colorSchemes = (process.env.AUDIT_SCHEMES ?? "light,dark")
  .split(",")
  .map((scheme) => scheme.trim())
  .filter((scheme) => scheme === "light" || scheme === "dark");

const widths = (process.env.AUDIT_WIDTHS ?? "1280,320")
  .split(",")
  .map((width) => Number(width.trim()))
  .filter((width) => Number.isFinite(width) && width > 0);

const base = new URL(baseUrl);
const browser = await chromium.launch({ args: ["--no-sandbox", "--disable-setuid-sandbox"] });
let failed = false;
let checks = 0;

for (const scheme of colorSchemes) {
  for (const width of widths) {
    const context = await browser.newContext({
      colorScheme: scheme,
      viewport: { width, height: 900 }
    });
    const page = await context.newPage();

    for (const route of routes) {
      const url = new URL(route.replace(/^\//, ""), base).toString();
      const label = `${route} [${scheme}, ${width}px]`;
      checks += 1;
      try {
        await page.goto(url, { waitUntil: "networkidle", timeout: 30_000 });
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
      } catch (error) {
        failed = true;
        console.error(`\n[axe] ${label} — could not check: ${error.message}`);
      }
    }

    await context.close();
  }
}

await browser.close();

console.log(`\n[axe] ${checks} checks completed.`);
if (failed) {
  process.exit(1);
}
