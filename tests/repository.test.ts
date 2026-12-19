import { describe, expect, it } from "vitest";
import {
  dedupeContributorLogins,
  discoverProjectRepositories,
  inferRepositoryRole,
  parseGitHubRepository,
  primaryRepository,
  repositoryIdentity
} from "../src/lib/repository";

const BEBBO_MOBILE = "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile/";
const BEBBO_CMS = "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/";

describe("GitHub repository parsing", () => {
  it("accepts the Bebbo URLs with trailing slashes", () => {
    expect(parseGitHubRepository(BEBBO_MOBILE)).toMatchObject({
      owner: "UNICEFECAR",
      repo: "parenting-app-bebbo-mobile",
      id: "github:unicefecar/parenting-app-bebbo-mobile",
      canonicalUrl: "https://github.com/UNICEFECAR/parenting-app-bebbo-mobile",
      originalUrl: BEBBO_MOBILE
    });
    expect(parseGitHubRepository(BEBBO_CMS)?.id).toBe("github:unicefecar/parenting-app-bebbo-cms");
  });

  it("normalises .git, query, fragment and subpaths", () => {
    const parsed = parseGitHubRepository(
      "https://www.GitHub.com/UNICEFECAR/parenting-app-bebbo-mobile.git/tree/main/app?tab=readme#top"
    );
    expect(parsed?.id).toBe("github:unicefecar/parenting-app-bebbo-mobile");
    expect(parsed?.canonicalUrl).toBe("https://github.com/UNICEFECAR/parenting-app-bebbo-mobile");
  });

  it("uses a case-insensitive identity while preserving the submitted URL", () => {
    const parsed = parseGitHubRepository(
      "https://github.com/UnicefEcar/Parenting-App-Bebbo-Mobile/"
    );
    expect(parsed?.id).toBe("github:unicefecar/parenting-app-bebbo-mobile");
    expect(parsed?.canonicalUrl).toBe("https://github.com/UnicefEcar/Parenting-App-Bebbo-Mobile");
    expect(parsed?.originalUrl).toBe("https://github.com/UnicefEcar/Parenting-App-Bebbo-Mobile/");
    expect(repositoryIdentity("https://github.com/unicefecar/parenting-app-bebbo-mobile")).toBe(
      parsed?.id
    );
  });

  it("rejects organization pages, non-GitHub hosts, credentials, ports and invalid names", () => {
    expect(parseGitHubRepository("https://github.com/UNICEFECAR")).toBeNull();
    expect(parseGitHubRepository("https://gitlab.com/owner/repo")).toBeNull();
    expect(parseGitHubRepository("http://github.com/owner/repo")).toBeNull();
    expect(parseGitHubRepository("https://user:pass@github.com/owner/repo")).toBeNull();
    expect(parseGitHubRepository("https://github.com:8443/owner/repo")).toBeNull();
    expect(parseGitHubRepository("https://github.com/owner/repo with space")).toBeNull();
    expect(parseGitHubRepository("https://github.com/owner/.git")).toBeNull();
    expect(parseGitHubRepository("https://github.com/orgs/PSMRI")).toBeNull();
    expect(parseGitHubRepository("https://github.com/users/someone")).toBeNull();
  });
});

describe("project repository discovery", () => {
  it("keeps both Bebbo repositories and deduplicates trailing-slash variants", () => {
    const repositories = discoverProjectRepositories([
      BEBBO_MOBILE,
      BEBBO_CMS,
      "https://github.com/unicefecar/parenting-app-bebbo-mobile.git/",
      "https://github.com/UNICEFECAR/parenting-app-bebbo-CMS/tree/main"
    ]);
    expect(repositories).toHaveLength(2);
    expect(repositories.map((repository) => repository.role)).toEqual([
      "mobile application",
      "backend"
    ]);
    expect(repositories[0].originalUrl).toBe(BEBBO_MOBILE);
    expect(primaryRepository(repositories)?.repo).toBe("parenting-app-bebbo-mobile");
  });

  it("infers roles deterministically", () => {
    expect(inferRepositoryRole({ repo: "bebbo-mobile" })).toBe("mobile application");
    expect(inferRepositoryRole({ repo: "bebbo-cms" })).toBe("backend");
    expect(inferRepositoryRole({ repo: "docs" })).toBe("documentation");
    expect(inferRepositoryRole({ repo: "helm-charts" })).toBe("deployment");
    expect(inferRepositoryRole({ repo: "sdk-js" })).toBe("sdk");
    expect(inferRepositoryRole({ repo: "frontend" })).toBe("frontend");
    expect(inferRepositoryRole({ repo: "mystery" })).toBe("unknown");
    expect(inferRepositoryRole({ repo: "fhircore" })).toBe("core application");
  });
});

describe("contributor identity deduplication", () => {
  it("deduplicates case-insensitive GitHub logins across repositories", () => {
    const result = dedupeContributorLogins([
      { contributor_logins: ["Alice", "bob"], contributors_complete: true },
      { contributor_logins: ["alice", "carol"], contributors_complete: true }
    ] as never);
    expect(result).toEqual({ logins: ["alice", "bob", "carol"], complete: true });
  });

  it("reports incomplete repository pagination instead of a fake project total", () => {
    const result = dedupeContributorLogins([
      { contributor_logins: ["alice"], contributors_complete: true },
      { contributor_logins: ["bob"], contributors_complete: false }
    ] as never);
    expect(result.logins).toEqual(["alice", "bob"]);
    expect(result.complete).toBe(false);
  });
});
