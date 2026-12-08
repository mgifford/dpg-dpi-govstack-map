/**
 * Deterministic technology detection for repository technical profiles.
 *
 * Only curated package and file rules produce evidence. Nothing is installed or executed, and a
 * development dependency is never reported as a runtime dependency. Manifests are parsed as text;
 * the detector does not resolve transitive dependencies.
 */

export type TechnologyRole =
  | "runtime"
  | "development"
  | "testing"
  | "deployment"
  | "external_service"
  | "unknown";

export type TechnologyConfidence = "confirmed" | "inferred" | "declared";

export interface TechnologyEvidence {
  technologyId: string;
  category: string;
  role: TechnologyRole;
  declaredVersion: string | null;
  confidence: TechnologyConfidence;
  repositoryId: string;
  sourcePath: string | null;
  sourceUrl: string;
  observedAt: string;
  detectionRule: string;
}

export interface RepositoryTechnicalProfile {
  repositoryId: string;
  revision: string | null;
  languages: Record<string, number> | null;
  technologies: TechnologyEvidence[];
  observedAt: string | null;
}

export interface TechnologyRule {
  ecosystem: string;
  package: string;
  technology: string;
  category: string;
  role: TechnologyRole;
}

export interface ManifestInput {
  repositoryId: string;
  path: string;
  content: string;
  fileUrl: string;
  observedAt: string;
}

export const technologyRules: TechnologyRule[] = [
  {
    ecosystem: "composer",
    package: "drupal/core",
    technology: "drupal",
    category: "cms",
    role: "runtime"
  },
  {
    ecosystem: "composer",
    package: "drupal/core-recommended",
    technology: "drupal",
    category: "cms",
    role: "runtime"
  },
  {
    ecosystem: "composer",
    package: "symfony/framework-bundle",
    technology: "symfony",
    category: "framework",
    role: "runtime"
  },
  {
    ecosystem: "composer",
    package: "doctrine/orm",
    technology: "doctrine",
    category: "orm",
    role: "runtime"
  },
  {
    ecosystem: "composer",
    package: "phpunit/phpunit",
    technology: "phpunit",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "npm",
    package: "react",
    technology: "react",
    category: "frontend-framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "react-native",
    technology: "react-native",
    category: "mobile-framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "next",
    technology: "nextjs",
    category: "framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "vue",
    technology: "vue",
    category: "frontend-framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "@angular/core",
    technology: "angular",
    category: "frontend-framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "express",
    technology: "express",
    category: "web-framework",
    role: "runtime"
  },
  {
    ecosystem: "npm",
    package: "typescript",
    technology: "typescript",
    category: "language",
    role: "development"
  },
  { ecosystem: "npm", package: "jest", technology: "jest", category: "testing", role: "testing" },
  {
    ecosystem: "npm",
    package: "vitest",
    technology: "vitest",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "npm",
    package: "playwright",
    technology: "playwright",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "npm",
    package: "cypress",
    technology: "cypress",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "npm",
    package: "@storybook/react",
    technology: "storybook",
    category: "development",
    role: "development"
  },
  {
    ecosystem: "pypi",
    package: "django",
    technology: "django",
    category: "framework",
    role: "runtime"
  },
  {
    ecosystem: "pypi",
    package: "wagtail",
    technology: "wagtail",
    category: "cms",
    role: "runtime"
  },
  {
    ecosystem: "pypi",
    package: "flask",
    technology: "flask",
    category: "web-framework",
    role: "runtime"
  },
  {
    ecosystem: "pypi",
    package: "fastapi",
    technology: "fastapi",
    category: "web-framework",
    role: "runtime"
  },
  {
    ecosystem: "pypi",
    package: "pytest",
    technology: "pytest",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "pypi",
    package: "numpy",
    technology: "numpy",
    category: "library",
    role: "runtime"
  },
  {
    ecosystem: "pypi",
    package: "pandas",
    technology: "pandas",
    category: "library",
    role: "runtime"
  },
  {
    ecosystem: "maven",
    package: "org.springframework.boot:spring-boot-starter",
    technology: "spring-boot",
    category: "framework",
    role: "runtime"
  },
  {
    ecosystem: "maven",
    package: "junit:junit",
    technology: "junit",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "gradle",
    package: "org.springframework.boot:spring-boot-starter",
    technology: "spring-boot",
    category: "framework",
    role: "runtime"
  },
  {
    ecosystem: "gradle",
    package: "org.junit.jupiter:junit-jupiter",
    technology: "junit",
    category: "testing",
    role: "testing"
  },
  {
    ecosystem: "go",
    package: "github.com/gin-gonic/gin",
    technology: "gin",
    category: "web-framework",
    role: "runtime"
  },
  {
    ecosystem: "go",
    package: "gorm.io/gorm",
    technology: "gorm",
    category: "orm",
    role: "runtime"
  },
  {
    ecosystem: "cargo",
    package: "actix-web",
    technology: "actix-web",
    category: "web-framework",
    role: "runtime"
  },
  {
    ecosystem: "cargo",
    package: "tokio",
    technology: "tokio",
    category: "runtime",
    role: "runtime"
  },
  {
    ecosystem: "cargo",
    package: "serde",
    technology: "serde",
    category: "library",
    role: "runtime"
  },
  {
    ecosystem: "gem",
    package: "rails",
    technology: "ruby-on-rails",
    category: "framework",
    role: "runtime"
  },
  { ecosystem: "gem", package: "rspec", technology: "rspec", category: "testing", role: "testing" },
  {
    ecosystem: "pub",
    package: "flutter",
    technology: "flutter",
    category: "mobile-framework",
    role: "runtime"
  },
  {
    ecosystem: "pub",
    package: "provider",
    technology: "provider",
    category: "library",
    role: "runtime"
  }
];

const RULE_MAP = new Map(
  technologyRules.map((rule) => [`${rule.ecosystem}:${rule.package.toLowerCase()}`, rule])
);

export function canonicalTechnologyId(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function technologyRuleFor(
  ecosystem: string,
  packageName: string
): TechnologyRule | undefined {
  return RULE_MAP.get(`${ecosystem}:${packageName.trim().toLowerCase()}`);
}

const TECHNOLOGY_NAMES: Record<string, string> = {
  "react-native": "React Native",
  phpunit: "PHPUnit",
  typescript: "TypeScript",
  javascript: "JavaScript",
  nextjs: "Next.js",
  "ruby-on-rails": "Ruby on Rails",
  "spring-boot": "Spring Boot",
  "github-actions": "GitHub Actions",
  "docker-compose": "Docker Compose",
  ruby: "Ruby",
  php: "PHP",
  csharp: "C#",
  cpp: "C++"
};

const CATEGORY_NAMES: Record<string, string> = {
  cms: "CMS",
  framework: "Framework",
  "web-framework": "Web framework",
  "frontend-framework": "Frontend framework",
  "mobile-framework": "Mobile framework",
  orm: "ORM",
  testing: "Testing",
  deployment: "Deployment",
  ci: "CI",
  api: "API",
  language: "Language",
  library: "Library",
  development: "Development",
  localization: "Localization",
  runtime: "Runtime"
};

const ROLE_NAMES: Record<TechnologyRole, string> = {
  runtime: "Runtime",
  development: "Development",
  testing: "Testing",
  deployment: "Deployment",
  external_service: "External service",
  unknown: "Unknown"
};

export function technologyDisplayName(technologyId: string): string {
  const id = canonicalTechnologyId(technologyId);
  const known = TECHNOLOGY_NAMES[id];
  if (known) return known;
  return id
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function technologyCategoryLabel(category: string): string {
  return CATEGORY_NAMES[category.toLowerCase()] ?? category;
}

export function technologyRoleLabel(role: TechnologyRole): string {
  return ROLE_NAMES[role] ?? role;
}

function evidenceFor(
  rule: TechnologyRule,
  input: ManifestInput,
  version: string | null,
  role: TechnologyRole,
  section: string
): TechnologyEvidence {
  return {
    technologyId: canonicalTechnologyId(rule.technology),
    category: rule.category,
    role,
    declaredVersion: version?.trim() || null,
    confidence: "confirmed",
    repositoryId: input.repositoryId,
    sourcePath: input.path,
    sourceUrl: input.fileUrl,
    observedAt: input.observedAt,
    detectionRule: `${rule.ecosystem}:${section}:${rule.package}`
  };
}

function dependencyRole(rule: TechnologyRule, section: string): TechnologyRole {
  if (section === "devDependencies" || section === "require-dev" || section === "dev-packages") {
    return rule.role === "testing" ? "testing" : "development";
  }
  if (section === "test" || section === "tests" || section === "dev") {
    return rule.role === "testing" ? "testing" : "development";
  }
  return rule.role;
}

function packageNameFromSpec(spec: string): string {
  return spec
    .trim()
    .replace(/^["']|["']$/g, "")
    .split(/[<>=!~;[\s]/)[0]
    .trim();
}

function versionFromSpec(spec: string): string | null {
  const match = spec.match(/[<>=!~^]+\s*([^;,\s"']+)/);
  return match ? match[1].trim() : null;
}

function fromJsonDependencies(
  input: ManifestInput,
  section: string,
  ecosystem: string,
  entries: Record<string, unknown>
): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  for (const [name, version] of Object.entries(entries)) {
    if (typeof version !== "string") continue;
    const rule = technologyRuleFor(ecosystem, name);
    if (!rule) continue;
    evidence.push(evidenceFor(rule, input, version, dependencyRole(rule, section), section));
  }
  return evidence;
}

function parseJson(input: ManifestInput): Record<string, unknown> | null {
  try {
    const value = JSON.parse(input.content) as unknown;
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function detectPackageJson(input: ManifestInput): TechnologyEvidence[] {
  const json = parseJson(input);
  if (!json) return [];
  const sections = ["dependencies", "peerDependencies", "optionalDependencies", "devDependencies"];
  return sections.flatMap((section) => {
    const entries = json[section];
    return entries && typeof entries === "object"
      ? fromJsonDependencies(input, section, "npm", entries as Record<string, unknown>)
      : [];
  });
}

function detectComposerJson(input: ManifestInput): TechnologyEvidence[] {
  const json = parseJson(input);
  if (!json) return [];
  const sections = ["require", "require-dev"];
  return sections.flatMap((section) => {
    const entries = json[section];
    if (!entries || typeof entries !== "object") return [];
    return fromJsonDependencies(input, section, "composer", entries as Record<string, unknown>);
  });
}

function detectRequirements(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  for (const rawLine of input.content.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    if (!line || line.startsWith("-")) continue;
    const name = packageNameFromSpec(line);
    const rule = technologyRuleFor("pypi", name);
    if (!rule) continue;
    evidence.push(evidenceFor(rule, input, versionFromSpec(line), rule.role, "requirements"));
  }
  return evidence;
}

function detectPipfile(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  let section = "";
  for (const rawLine of input.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    const heading = line.match(/^\[([^\]]+)\]$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    if (section !== "packages" && section !== "dev-packages") continue;
    const match = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*["']?([^"']+)["']?/);
    if (!match) continue;
    const rule = technologyRuleFor("pypi", match[1]);
    if (!rule) continue;
    evidence.push(
      evidenceFor(
        rule,
        input,
        match[2],
        section === "dev-packages" ? "development" : "runtime",
        section
      )
    );
  }
  return evidence;
}

function detectPyproject(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  const lines = input.content.split(/\r?\n/);
  let section = "";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    const heading = line.match(/^\[([^\]]+)\]$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    if (section === "project" && /^dependencies\s*=\s*\[/.test(line)) {
      let block = line;
      while (!block.includes("]") && index + 1 < lines.length) {
        index += 1;
        block += `\n${lines[index]}`;
      }
      for (const match of block.matchAll(/["']([^"']+)["']/g)) {
        const spec = match[1];
        const name = packageNameFromSpec(spec);
        const rule = technologyRuleFor("pypi", name);
        if (rule)
          evidence.push(
            evidenceFor(rule, input, versionFromSpec(spec), rule.role, "project.dependencies")
          );
      }
      continue;
    }
    if (!section.includes("dependencies")) continue;
    const match = line.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.+)$/);
    if (!match) continue;
    const rule = technologyRuleFor("pypi", match[1]);
    if (!rule) continue;
    const dev = /dev|test/i.test(section);
    evidence.push(
      evidenceFor(
        rule,
        input,
        match[2].replace(/[{}"']/g, "").split(",")[0],
        dev ? "development" : "runtime",
        section
      )
    );
  }
  return evidence;
}

function detectPom(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  for (const match of input.content.matchAll(/<dependency>([\s\S]*?)<\/dependency>/g)) {
    const block = match[1];
    const artifact = block.match(/<artifactId>([^<]+)<\/artifactId>/)?.[1];
    const group = block.match(/<groupId>([^<]+)<\/groupId>/)?.[1] ?? "";
    const version = block.match(/<version>([^<]+)<\/version>/)?.[1] ?? null;
    const scope = block.match(/<scope>([^<]+)<\/scope>/)?.[1] ?? "";
    if (!artifact) continue;
    const rule =
      technologyRuleFor("maven", `${group}:${artifact}`) ?? technologyRuleFor("maven", artifact);
    if (!rule) continue;
    evidence.push(
      evidenceFor(rule, input, version, scope === "test" ? "testing" : rule.role, "dependency")
    );
  }
  return evidence;
}

function detectGradle(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  const pattern =
    /\b(implementation|api|compile|runtimeOnly|testImplementation|androidTestImplementation)\s*\(?\s*["']([^:"']+):([^:"']+)(?::([^"']+))?["']/g;
  for (const match of input.content.matchAll(pattern)) {
    const configuration = match[1];
    const coordinate = `${match[2]}:${match[3]}`;
    const rule = technologyRuleFor("gradle", coordinate);
    if (!rule) continue;
    evidence.push(
      evidenceFor(
        rule,
        input,
        match[4] ?? null,
        /test/i.test(configuration) ? "testing" : rule.role,
        configuration
      )
    );
  }
  return evidence;
}

function detectGoMod(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  const lines = input.content.split(/\r?\n/);
  let inRequire = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("require (")) {
      inRequire = true;
      continue;
    }
    if (inRequire && line === ")") {
      inRequire = false;
      continue;
    }
    const match = inRequire
      ? line.match(/^([^\s]+)\s+v?([^\s]+)/)
      : line.match(/^require\s+([^\s]+)\s+v?([^\s]+)/);
    if (!match) continue;
    const rule = technologyRuleFor("go", match[1]);
    if (rule) evidence.push(evidenceFor(rule, input, match[2], rule.role, "require"));
  }
  return evidence;
}

function detectCargo(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  let section = "";
  for (const rawLine of input.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    const heading = line.match(/^\[([^\]]+)\]$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    if (section !== "dependencies" && section !== "dev-dependencies") continue;
    const match = line.match(/^([A-Za-z0-9_-]+)\s*=\s*(.+)$/);
    if (!match) continue;
    const rule = technologyRuleFor("cargo", match[1]);
    if (!rule) continue;
    const version = match[2].match(/["']([^"']+)["']/)?.[1] ?? null;
    evidence.push(
      evidenceFor(
        rule,
        input,
        version,
        section === "dev-dependencies" ? "development" : rule.role,
        section
      )
    );
  }
  return evidence;
}

function detectGemfile(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  let development = false;
  for (const rawLine of input.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^group\s+:(development|test)/.test(line)) development = true;
    if (line === "end") development = false;
    const match = line.match(/^gem\s+["']([^"']+)["'](?:,\s*["']([^"']+)["'])?/);
    if (!match) continue;
    const rule = technologyRuleFor("gem", match[1]);
    if (rule) {
      evidence.push(
        evidenceFor(rule, input, match[2] ?? null, development ? "development" : rule.role, "gem")
      );
    }
  }
  return evidence;
}

function detectPubspec(input: ManifestInput): TechnologyEvidence[] {
  const evidence: TechnologyEvidence[] = [];
  let section = "";
  for (const rawLine of input.content.split(/\r?\n/)) {
    const line = rawLine.trim();
    const heading = line.match(/^([A-Za-z_]+):\s*$/);
    if (heading) {
      section = heading[1];
      continue;
    }
    if (section !== "dependencies" && section !== "dev_dependencies") continue;
    const match = line.match(/^([A-Za-z0-9_.-]+):\s*(.+)$/);
    if (!match) continue;
    const rule = technologyRuleFor("pub", match[1]);
    if (!rule) continue;
    evidence.push(
      evidenceFor(
        rule,
        input,
        match[2].replace(/["']/g, "").trim(),
        section === "dev_dependencies" ? "development" : rule.role,
        section
      )
    );
  }
  return evidence;
}

function fileRule(
  input: ManifestInput,
  technology: string,
  category: string,
  role: TechnologyRole,
  confidence: TechnologyConfidence = "inferred"
): TechnologyEvidence {
  return {
    technologyId: canonicalTechnologyId(technology),
    category,
    role,
    declaredVersion: null,
    confidence,
    repositoryId: input.repositoryId,
    sourcePath: input.path,
    sourceUrl: input.fileUrl,
    observedAt: input.observedAt,
    detectionRule: `file:${technology}`
  };
}

function detectFileEvidence(input: ManifestInput): TechnologyEvidence[] {
  const path = input.path.toLowerCase();
  const base = path.split("/").pop() ?? path;
  const evidence: TechnologyEvidence[] = [];
  if (base === "dockerfile" || base.endsWith(".dockerfile")) {
    evidence.push(fileRule(input, "docker", "deployment", "deployment", "declared"));
  }
  if (/^(docker-)?compose\.ya?ml$/.test(base)) {
    evidence.push(fileRule(input, "docker-compose", "deployment", "deployment", "declared"));
  }
  if (/(^|\/)(k8s|kubernetes)\//.test(path)) {
    evidence.push(fileRule(input, "kubernetes", "deployment", "deployment", "declared"));
  }
  if (/(^|\/)helm\//.test(path) || base === "chart.yaml") {
    evidence.push(fileRule(input, "helm", "deployment", "deployment", "declared"));
  }
  if (/^\.github\/workflows\/.+\.ya?ml$/.test(path)) {
    evidence.push(fileRule(input, "github-actions", "ci", "deployment", "declared"));
  }
  if (/^(openapi|swagger)\.(ya?ml|json)$/.test(base)) {
    evidence.push(fileRule(input, "openapi", "api", "runtime", "declared"));
  }
  const testFile = base.match(
    /^(jest|vitest|playwright|cypress|phpunit|pytest)\.(config\.)?(js|ts|cjs|mjs|json|xml|ini)$/
  );
  if (testFile) {
    const tech = testFile[1] === "pytest" ? "pytest" : testFile[1];
    evidence.push(fileRule(input, tech, "testing", "testing", "declared"));
  }
  if (/^(i18n|locales?|translations?)\//.test(path)) {
    evidence.push(fileRule(input, "i18n", "localization", "development"));
  }
  return evidence;
}

/** Detect technology evidence from one bounded manifest or configuration file. */
export function detectTechnologies(input: ManifestInput): TechnologyEvidence[] {
  const path = input.path.toLowerCase();
  const base = path.split("/").pop() ?? path;
  let evidence: TechnologyEvidence[] = [];
  if (base === "package.json") evidence = detectPackageJson(input);
  else if (base === "composer.json") evidence = detectComposerJson(input);
  else if (base === "requirements.txt") evidence = detectRequirements(input);
  else if (base === "pipfile") evidence = detectPipfile(input);
  else if (base === "pyproject.toml") evidence = detectPyproject(input);
  else if (base === "pom.xml") evidence = detectPom(input);
  else if (base === "build.gradle" || base === "build.gradle.kts") evidence = detectGradle(input);
  else if (base === "go.mod") evidence = detectGoMod(input);
  else if (base === "cargo.toml") evidence = detectCargo(input);
  else if (base === "gemfile") evidence = detectGemfile(input);
  else if (base === "pubspec.yaml" || base === "pubspec.yml") evidence = detectPubspec(input);
  return [...evidence, ...detectFileEvidence(input)];
}

/** Percentage language distribution from raw GitHub byte counts. */
export function languagePercentages(
  languages: Record<string, number> | null
): { language: string; bytes: number; percentage: number }[] {
  if (!languages) return [];
  const total = Object.values(languages).reduce((sum, bytes) => sum + bytes, 0);
  if (total <= 0) return [];
  return Object.entries(languages)
    .map(([language, bytes]) => ({
      language,
      bytes,
      percentage: Math.round((bytes / total) * 1000) / 10
    }))
    .sort((left, right) => right.bytes - left.bytes || left.language.localeCompare(right.language));
}

/** Build a deterministic profile, removing duplicate evidence from repeated sections/pages. */
export function buildRepositoryProfile(input: {
  repositoryId: string;
  revision?: string | null;
  languages?: Record<string, number> | null;
  technologies: TechnologyEvidence[];
  observedAt?: string | null;
}): RepositoryTechnicalProfile {
  const seen = new Set<string>();
  const technologies = [...input.technologies]
    .filter((evidence) => {
      const key = `${evidence.technologyId}|${evidence.role}|${evidence.sourcePath}|${evidence.declaredVersion}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (left, right) =>
        left.technologyId.localeCompare(right.technologyId) ||
        left.role.localeCompare(right.role) ||
        (left.sourcePath ?? "").localeCompare(right.sourcePath ?? "")
    );
  const languages = input.languages
    ? Object.fromEntries(
        Object.entries(input.languages).sort(([left], [right]) => left.localeCompare(right))
      )
    : null;
  return {
    repositoryId: input.repositoryId,
    revision: input.revision ?? null,
    languages,
    technologies,
    observedAt: input.observedAt ?? null
  };
}
