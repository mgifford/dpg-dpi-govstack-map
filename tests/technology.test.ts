import { describe, expect, it } from "vitest";
import {
  buildRepositoryProfile,
  canonicalTechnologyId,
  detectTechnologies,
  languagePercentages,
  technologyRuleFor
} from "../src/lib/technology";

const input = (path: string, content: string) => ({
  repositoryId: "github:unicefecar/parenting-app-bebbo-mobile",
  path,
  content,
  fileUrl: `https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/blob/main/${path}`,
  observedAt: "2026-12-08T00:00:00.000Z"
});

const roles = (path: string, content: string) =>
  Object.fromEntries(
    detectTechnologies(input(path, content)).map((evidence) => [
      evidence.technologyId,
      evidence.role
    ])
  );

describe("technology rules and detection", () => {
  it("detects Bebbo's React Native mobile application", () => {
    const found = roles(
      "package.json",
      JSON.stringify({
        dependencies: { "react-native": "0.74.0", react: "18.2.0" },
        devDependencies: { jest: "29.7.0", typescript: "5.6.3" }
      })
    );
    expect(found["react-native"]).toBe("runtime");
    expect(found.react).toBe("runtime");
    expect(found.jest).toBe("testing");
    expect(found.typescript).toBe("development");
  });

  it("detects Bebbo's Drupal CMS backend and keeps dev dependencies out of runtime", () => {
    const found = roles(
      "composer.json",
      JSON.stringify({
        require: { "drupal/core-recommended": "^10.2", "symfony/framework-bundle": "^7.0" },
        "require-dev": { "phpunit/phpunit": "^11.0" }
      })
    );
    expect(found.drupal).toBe("runtime");
    expect(found.symfony).toBe("runtime");
    expect(found.phpunit).toBe("testing");
  });

  it("detects Chamilo's Symfony and Doctrine runtime stack", () => {
    const found = roles(
      "composer.json",
      JSON.stringify({ require: { "symfony/framework-bundle": "^6.4", "doctrine/orm": "^2.17" } })
    );
    expect(found).toMatchObject({ symfony: "runtime", doctrine: "runtime" });
  });

  it("does not turn a development dependency into a runtime dependency", () => {
    const found = roles(
      "package.json",
      JSON.stringify({ dependencies: {}, devDependencies: { react: "^18.0.0" } })
    );
    expect(found.react).toBe("development");
  });

  it("parses Python, Maven, Gradle, Go, Cargo, Gem and pub manifests", () => {
    expect(
      roles("requirements.txt", "django==5.0\npytest==8.0\n# comment\nrequests==2.0\n")
    ).toMatchObject({ django: "runtime", pytest: "testing" });
    expect(
      roles("pyproject.toml", '[project]\ndependencies = ["django>=5.0", "pytest>=8.0"]\n')
    ).toMatchObject({ django: "runtime", pytest: "testing" });
    expect(
      roles(
        "pom.xml",
        "<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter</artifactId><version>3.2.0</version></dependency><dependency><groupId>junit</groupId><artifactId>junit</artifactId><scope>test</scope></dependency>"
      )
    ).toMatchObject({ "spring-boot": "runtime", junit: "testing" });
    expect(
      roles(
        "build.gradle",
        'dependencies { implementation "org.springframework.boot:spring-boot-starter:3.2.0" testImplementation "org.junit.jupiter:junit-jupiter:5.10.0" }'
      )
    ).toMatchObject({ "spring-boot": "runtime", junit: "testing" });
    expect(
      roles("go.mod", "module example\n\nrequire (\n  github.com/gin-gonic/gin v1.10.0\n)\n")
    ).toMatchObject({ gin: "runtime" });
    expect(
      roles("Cargo.toml", '[dependencies]\ntokio = "1.40"\n[dev-dependencies]\nactix-web = "4.9"\n')
    ).toMatchObject({ tokio: "runtime", "actix-web": "development" });
    expect(
      roles("Gemfile", 'gem "rails", "7.2"\ngroup :test do\n  gem "rspec"\nend\n')
    ).toMatchObject({
      "ruby-on-rails": "runtime",
      rspec: "development"
    });
    expect(
      roles(
        "pubspec.yaml",
        "dependencies:\n  flutter: 3.0.0\ndev_dependencies:\n  provider: 6.0.0\n"
      )
    ).toMatchObject({ flutter: "runtime", provider: "development" });
  });

  it("detects deployment, testing, API and localization files deterministically", () => {
    expect(roles("Dockerfile", "FROM php:8.2-apache\n")).toMatchObject({ docker: "deployment" });
    expect(roles(".github/workflows/ci.yml", "name: CI\n")).toMatchObject({
      "github-actions": "deployment"
    });
    expect(roles("openapi.yaml", "openapi: 3.0.0\n")).toMatchObject({ openapi: "runtime" });
    expect(roles("k8s/deployment.yaml", "kind: Deployment\n")).toMatchObject({
      kubernetes: "deployment"
    });
    expect(roles("jest.config.js", "module.exports = {};\n")).toMatchObject({ jest: "testing" });
    expect(roles("locales/en.json", "{}")).toMatchObject({ i18n: "development" });
  });

  it("ignores packages that are not in the controlled rules", () => {
    expect(roles("package.json", JSON.stringify({ dependencies: { mystery: "1.0.0" } }))).toEqual(
      {}
    );
    expect(technologyRuleFor("npm", "Mystery")).toBeUndefined();
  });

  it("calculates language percentages from raw bytes", () => {
    expect(languagePercentages({ JavaScript: 300, PHP: 100 })).toEqual([
      { language: "JavaScript", bytes: 300, percentage: 75 },
      { language: "PHP", bytes: 100, percentage: 25 }
    ]);
    expect(languagePercentages(null)).toEqual([]);
  });

  it("builds a deterministic, deduplicated profile", () => {
    const evidence = detectTechnologies(
      input("package.json", JSON.stringify({ dependencies: { "react-native": "0.74.0" } }))
    );
    const profile = buildRepositoryProfile({
      repositoryId: "github:unicefecar/parenting-app-bebbo-mobile",
      languages: { JavaScript: 300, TypeScript: 100 },
      technologies: [...evidence, ...evidence],
      observedAt: "2026-12-08T00:00:00.000Z"
    });
    expect(profile.technologies).toHaveLength(1);
    expect(profile.languages).toEqual({ JavaScript: 300, TypeScript: 100 });
    expect(buildRepositoryProfile({ ...profile, technologies: profile.technologies })).toEqual(
      profile
    );
  });

  it("normalises stable technology identifiers", () => {
    expect(canonicalTechnologyId("React Native")).toBe("react-native");
    expect(canonicalTechnologyId("  C++ ")).toBe("c");
  });
});
