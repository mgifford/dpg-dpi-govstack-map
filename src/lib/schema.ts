import { z } from "zod";
import { COLLECTION_STATES } from "./collection.js";

export const linkSchema = z.string().url();

export const provenanceEntrySchema = z.object({
  source: z.string(),
  retrieved_at: z.string(),
  confidence: z.number().min(0).max(1).default(1),
  kind: z.enum(["declared", "inferred", "manual", "scraped"]).default("manual"),
  note: z.string().default("")
});

export const provenanceMapSchema = z.record(z.string(), z.array(provenanceEntrySchema)).default({});

export const maturityDimensionSchema = z.object({
  /** Null when the inputs were not measured; the rationale says so. */
  score: z.number().min(0).max(100).nullable().default(null),
  rationale: z.string().default("")
});

export const maturityScoresSchema = z.object({
  code: maturityDimensionSchema,
  governance: maturityDimensionSchema,
  stewardship: maturityDimensionSchema,
  public_sector: maturityDimensionSchema,
  accessibility: maturityDimensionSchema,
  sustainability: maturityDimensionSchema,
  security: maturityDimensionSchema,
  interoperability: maturityDimensionSchema,
  procurement: maturityDimensionSchema,
  community: maturityDimensionSchema,
  documentation: maturityDimensionSchema
});

export const maturityBandSchema = z.enum(["nascent", "emerging", "growing", "mature", "leading"]);

/**
 * How much evidence stands behind one Community Health value.
 *
 * These are deliberately about evidence, not about whether a project is good. A missing value is
 * never "weak"; it is not measured. `partial` covers a proxy or a value that only covers part of
 * the concept. `stale` keeps the old value but says when it was read. `conflicting` means two
 * sources disagree and the atlas refuses to average them.
 */
export const communityHealthStateSchema = z.enum([
  "measured",
  "partial",
  "not-measured",
  "not-assessed",
  "not-applicable",
  "stale",
  "conflicting",
  "unavailable"
]);

export const communityHealthConfidenceSchema = z.enum(["high", "medium", "low", "unknown"]);

export const communityHealthDimensionKeySchema = z.enum([
  "activity",
  "responsiveness",
  "contributor_health",
  "sustainability",
  "governance",
  "documentation",
  "accessibility",
  "adoption"
]);

export const communityHealthSamplePeriodSchema = z.object({
  /** ISO date or timestamp. Null means the source did not expose a start, e.g. all-time counts. */
  start: z.string().nullable().default(null),
  /** ISO date or timestamp for the end of the window. */
  end: z.string().nullable().default(null)
});

export const communityHealthSampleSchema = z.object({
  /** Number of observations behind the value. For counts this is the count itself. */
  size: z.number().int().min(0).nullable().default(null),
  /** For a rate or share: the part counted in the numerator. */
  numerator: z.number().min(0).nullable().default(null),
  /** For a rate or share: the whole. */
  denominator: z.number().min(0).nullable().default(null),
  period: communityHealthSamplePeriodSchema.nullable().default(null),
  /** Human-readable period, because an all-time denominator has no clean start date. */
  period_label: z.string().default(""),
  /** How bots were handled, in words. Required for any median or average. */
  bot_filtering: z.string().default("not recorded")
});

export const communityHealthCoverageSchema = z.object({
  measured: z.number().int().min(0),
  partial: z.number().int().min(0),
  missing: z.number().int().min(0),
  total: z.number().int().min(1),
  label: z.string().min(1)
});

/**
 * Accessibility is an assessment, not a repository file check. `ACCESSIBILITY.md` presence is
 * useful evidence but is not WCAG conformance, and its absence is not a failed audit.
 */
export const accessibilityAssessmentSchema = z.object({
  assessment_status: z.enum(["not-assessed", "self-declared", "third-party-audited", "tested"]),
  wcag_target: z.string().nullable().default(null),
  scope: z.string().nullable().default(null),
  assistive_technologies: z.array(z.string()).default([]),
  evidence_url: z.string().nullable().default(null),
  assessment_date: z.string().nullable().default(null),
  known_barriers: z.array(z.string()).default([]),
  /** Numeric result from the assessment. Optional: many audits report findings, not a score. */
  score: z.number().min(0).max(100).nullable().default(null)
});

const PERCENTAGE_METRICS = new Set(["issue_closure_rate", "issue_closure_percentage"]);
const MEDIAN_METRICS = new Set(["median_issue_response_hours", "median_first_response_hours"]);
const COMPOSITE_METRICS = new Set([
  "activity_score",
  "sustainability_score",
  "ecosystem_score",
  "governance_maturity",
  "documentation_quality",
  "contributor_diversity_index"
]);

function hasSignalValue(value: unknown): boolean {
  return value !== null && value !== undefined && value !== "";
}

function isIsoLike(value: string | null): boolean {
  return value != null && !Number.isNaN(Date.parse(value));
}

export const communityHealthSignalSchema = z
  .object({
    metric: z.string().min(1),
    label: z.string().min(1),
    dimension: communityHealthDimensionKeySchema,
    /** Null when the value is missing, not assessed, unavailable or conflicting. */
    value: z.union([z.number(), z.string()]).nullable().default(null),
    display: z.string().min(1),
    state: communityHealthStateSchema,
    source: z.string().min(1),
    source_url: z.string().nullable().default(null),
    retrieved_at: z.string().nullable().default(null),
    method: z.string().min(1),
    confidence: communityHealthConfidenceSchema,
    sample_size: z.number().int().min(0).nullable().default(null),
    sample: communityHealthSampleSchema.nullable().default(null),
    limitations: z.array(z.string()).default([]),
    /** Specific disagreements when state is `conflicting`. */
    conflicts: z.array(z.string()).default([]),
    /** Required for composite scores, so missing inputs are not mistaken for failures. */
    coverage: communityHealthCoverageSchema.nullable().default(null),
    /** Required for the accessibility metric. */
    accessibility: accessibilityAssessmentSchema.nullable().default(null),
    notes: z.string().default("")
  })
  .superRefine((signal, ctx) => {
    const hasValue = hasSignalValue(signal.value);

    if (hasValue) {
      if (!signal.source.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["source"],
          message: "A non-null value must name its source."
        });
      }
      if (!isIsoLike(signal.retrieved_at)) {
        ctx.addIssue({
          code: "custom",
          path: ["retrieved_at"],
          message: "A non-null value must carry a valid retrieval date."
        });
      }
      if (!signal.method.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["method"],
          message: "A non-null value must explain how it was measured."
        });
      }
    }

    if (!hasValue && signal.state === "measured") {
      ctx.addIssue({
        code: "custom",
        path: ["state"],
        message: "A missing value cannot be labelled measured."
      });
    }

    if (
      hasValue &&
      ["not-measured", "not-assessed", "not-applicable", "unavailable"].includes(signal.state)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["value"],
        message:
          "A value in a not-measured, not-assessed, not-applicable or unavailable state is missing evidence and must be null."
      });
    }

    if (!hasValue && signal.state === "stale") {
      ctx.addIssue({
        code: "custom",
        path: ["state"],
        message: "A stale value must retain the old value and its date."
      });
    }

    if (signal.state === "conflicting") {
      if (hasValue) {
        ctx.addIssue({
          code: "custom",
          path: ["value"],
          message: "Conflicting sources must be shown as conflicting, not reduced to one value."
        });
      }
      if (signal.conflicts.length === 0) {
        ctx.addIssue({
          code: "custom",
          path: ["conflicts"],
          message: "A conflicting signal must list the conflicting values."
        });
      }
    }

    if (PERCENTAGE_METRICS.has(signal.metric) && hasValue) {
      const sample = signal.sample;
      if (
        !sample ||
        sample.numerator == null ||
        sample.denominator == null ||
        sample.size == null ||
        sample.size <= 0 ||
        sample.denominator <= 0 ||
        sample.numerator > sample.denominator ||
        !sample.period_label.trim()
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["sample"],
          message:
            "A percentage must carry a numerator, denominator, sample size and sample period."
        });
      }
    }

    if (MEDIAN_METRICS.has(signal.metric) && hasValue) {
      if (signal.sample_size == null || signal.sample_size <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["sample_size"],
          message: "A median or average must state its sample size."
        });
      }
      if (!signal.sample || !signal.sample.bot_filtering.trim()) {
        ctx.addIssue({
          code: "custom",
          path: ["sample"],
          message: "A median or average must state how bots were handled."
        });
      }
    }

    if (signal.metric === "accessibility") {
      if (!signal.accessibility) {
        ctx.addIssue({
          code: "custom",
          path: ["accessibility"],
          message: "Accessibility must carry an assessment record."
        });
        return;
      }
      if (signal.accessibility.assessment_status === "not-assessed") {
        if (hasValue) {
          ctx.addIssue({
            code: "custom",
            path: ["value"],
            message: "Accessibility has no score without an assessment."
          });
        }
        if (signal.state !== "not-assessed") {
          ctx.addIssue({
            code: "custom",
            path: ["state"],
            message: "An unassessed accessibility record must use state not-assessed."
          });
        }
      } else {
        if (!signal.accessibility.wcag_target?.trim()) {
          ctx.addIssue({
            code: "custom",
            path: ["accessibility", "wcag_target"],
            message: "An accessibility assessment must state its WCAG target and version."
          });
        }
        if (!signal.accessibility.scope?.trim()) {
          ctx.addIssue({
            code: "custom",
            path: ["accessibility", "scope"],
            message: "An accessibility assessment must state its scope."
          });
        }
        if (!signal.accessibility.evidence_url?.trim()) {
          ctx.addIssue({
            code: "custom",
            path: ["accessibility", "evidence_url"],
            message: "An accessibility assessment must link to its evidence."
          });
        }
        if (!isIsoLike(signal.accessibility.assessment_date)) {
          ctx.addIssue({
            code: "custom",
            path: ["accessibility", "assessment_date"],
            message: "An accessibility assessment must state its assessment date."
          });
        }
      }
    }

    if (COMPOSITE_METRICS.has(signal.metric) && hasValue && !signal.coverage) {
      ctx.addIssue({
        code: "custom",
        path: ["coverage"],
        message: "A composite score must state how many inputs were measured."
      });
    }
  });

export const communityHealthDimensionSchema = z.object({
  key: communityHealthDimensionKeySchema,
  label: z.string().min(1),
  state: communityHealthStateSchema,
  summary: z.string().min(1),
  coverage: communityHealthCoverageSchema,
  /** Adoption is context, not a Community Health dimension; it is never counted as health. */
  in_community_health: z.boolean(),
  signals: z.array(communityHealthSignalSchema).min(1)
});

export const communityHealthSnapshotSchema = z.object({
  state: z.enum(["fresh", "stale", "unavailable"]),
  checked_at: z.string().nullable().default(null),
  age_days: z.number().int().min(0).nullable().default(null),
  stale_after_days: z.number().int().positive()
});

export const communityHealthAssessmentCoverageSchema = z.object({
  dimensions_with_evidence: z.number().int().min(0),
  dimensions_total: z.number().int().positive(),
  measured_signals: z.number().int().min(0),
  partial_signals: z.number().int().min(0),
  missing_signals: z.number().int().min(0),
  total_signals: z.number().int().positive(),
  label: z.string().min(1)
});

export const communityHealthAssessmentSchema = z.object({
  version: z.string().min(1),
  generated_at: z.string(),
  reference_date: z.string(),
  snapshot: communityHealthSnapshotSchema,
  coverage: communityHealthAssessmentCoverageSchema,
  dimensions: z.array(communityHealthDimensionSchema).min(1)
});

export type CommunityHealthState = z.infer<typeof communityHealthStateSchema>;
export type CommunityHealthConfidence = z.infer<typeof communityHealthConfidenceSchema>;
export type CommunityHealthDimensionKey = z.infer<typeof communityHealthDimensionKeySchema>;
export type CommunityHealthSignal = z.infer<typeof communityHealthSignalSchema>;
export type CommunityHealthDimension = z.infer<typeof communityHealthDimensionSchema>;
export type CommunityHealthAssessment = z.infer<typeof communityHealthAssessmentSchema>;
export type AccessibilityAssessment = z.infer<typeof accessibilityAssessmentSchema>;
export type CommunityHealthCoverage = z.infer<typeof communityHealthCoverageSchema>;
export type MaturityScores = z.infer<typeof maturityScoresSchema>;

export const govstackBuildingBlockSchema = z.enum([
  "Cloud Infrastructure",
  "Consent",
  "Digital Registries",
  "Digital Registries APIs",
  "E-Marketplace",
  "GIS",
  "Identity",
  "Information Mediator",
  "Messaging",
  "Payment",
  "Registration",
  "Workflow"
]);

export const licenseModelSchema = z.enum([
  "open-source",
  "source-available",
  "mixed",
  "proprietary",
  "unknown"
]);

interface MaturityScoreInput {
  activity_score: number;
  sustainability_score: number;
  accessibility_score: number;
  community_health: {
    governance_maturity: number;
    documentation_quality: number;
    issue_closure_rate: number | null;
    security_advisories_open: number | null;
  };
  deployment_countries: string[];
  standards_alignment: string[];
  interoperability_frameworks: string[];
  licenses: string[];
  accessibility_assessment?: { assessment_status: string; score?: number | null } | undefined;
}

/**
 * The dimension scores the Atlas derives from a project's current inputs.
 *
 * This is the same derivation the schema has always documented; extracting it lets the monthly
 * update refresh derived scores after it refreshes the inputs. Curated scores are left alone. Two
 * placeholders are corrected here because they made a score impossible to interpret:
 * accessibility is null without an assessment (not 0), and community is null without issue counts
 * (not 0).
 */
export function deriveMaturityScores(project: MaturityScoreInput): MaturityScores {
  const accessibilityAssessed =
    project.accessibility_assessment != null &&
    project.accessibility_assessment.assessment_status !== "not-assessed";

  return {
    code: { score: project.activity_score, rationale: "Derived from activity metrics." },
    governance: {
      score: project.community_health.governance_maturity,
      rationale: "Derived from governance transparency indicators."
    },
    stewardship: {
      score: project.sustainability_score,
      rationale: "Derived from sustainability inputs until manual stewardship data is added."
    },
    public_sector: {
      score: Math.min(100, project.deployment_countries.length * 12),
      rationale: "Estimated from known deployments."
    },
    accessibility: accessibilityAssessed
      ? project.accessibility_assessment?.score != null
        ? {
            score: project.accessibility_assessment.score,
            rationale: "Derived from the numeric result recorded in the accessibility assessment."
          }
        : {
            score: null,
            rationale:
              "An accessibility assessment is recorded, but it has no numeric score; the legacy accessibility_score is not used."
          }
      : {
          score: null,
          rationale:
            "Not assessed: no accessibility audit, conformance report, or self-declaration is recorded."
        },
    sustainability: {
      score: project.sustainability_score,
      rationale: "Derived from sustainability score."
    },
    security:
      project.community_health.security_advisories_open == null
        ? {
            score: null,
            rationale:
              "Not measured: no public source lists this project's open security advisories."
          }
        : {
            score: Math.max(0, 100 - project.community_health.security_advisories_open * 15),
            rationale: "Derived from open security advisories."
          },
    interoperability: {
      score: Math.min(
        100,
        project.standards_alignment.length * 20 + project.interoperability_frameworks.length * 20
      ),
      rationale: "Estimated from standards and interoperability frameworks."
    },
    procurement: {
      score: Math.min(
        100,
        project.deployment_countries.length * 10 + (project.licenses.length > 0 ? 20 : 0)
      ),
      rationale: "Estimated from deployments and licensing clarity."
    },
    community:
      project.community_health.issue_closure_rate == null
        ? { score: null, rationale: "Not measured: no issue counts were read." }
        : {
            score: Math.round(project.community_health.issue_closure_rate * 100),
            rationale: "Derived from issue closure rate and contributor health."
          },
    documentation: {
      score: project.community_health.documentation_quality,
      rationale: "Derived from documentation quality."
    }
  };
}

export const projectSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    description: z.string(),
    category: z.string(),
    subcategory: z.string().optional().default(""),
    project_type: z.string(),
    categories: z.array(z.string()).default([]),
    subcategories: z.array(z.string()).default([]),
    project_types: z.array(z.string()).default([]),
    tags: z.array(z.string()).default([]),
    website: z.string().url().optional().or(z.literal("")),
    project_page: z.string().url().optional().or(z.literal("")),
    repository_urls: z.array(linkSchema).default([]),
    documentation_urls: z.array(linkSchema).default([]),
    licenses: z.array(z.string()).default([]),
    license_model: licenseModelSchema.optional(),
    licensing_concerns: z.string().default(""),
    governance_model: z.string().default("unknown"),
    funding_model: z.string().default("unknown"),
    standards_alignment: z.array(z.string()).default([]),
    interoperability_frameworks: z.array(z.string()).default([]),
    govstack_building_blocks: z.array(govstackBuildingBlockSchema).default([]),
    govstack_listed: z.boolean().default(false),
    govstack_compliance_level: z.number().min(1).max(2).optional().nullable(),
    govstack_notes: z.string().default(""),
    deployment_countries: z.array(z.string()).default([]),
    steward_organizations: z.array(z.string()).default([]),
    maintainers: z.array(z.string()).default([]),
    related_projects: z.array(z.string()).default([]),
    sdgs: z.array(z.string()).default([]),
    dpi_domains: z.array(z.string()).default([]),
    maturity_level: z.enum(["emerging", "growing", "mature", "stagnant", "abandoned"]),
    sustainability_score: z.number().min(0).max(100),
    activity_score: z.number().min(0).max(100),
    ecosystem_score: z.number().min(0).max(100),
    accessibility_score: z.number().min(0).max(100),
    community_health: z.object({
      commits_last_12_months: z.number().min(0),
      contributors_last_12_months: z.number().min(0),
      /** Closed issues as a share of all issues; null when no issue counts were read. */
      issue_closure_rate: z.number().min(0).max(1).nullable().default(null),
      median_issue_response_hours: z.number().min(0),
      releases_last_12_months: z.number().min(0),
      contributor_diversity_index: z.number().min(0).max(1),
      governance_maturity: z.number().min(0).max(100),
      documentation_quality: z.number().min(0).max(100),
      onboarding_quality: z.number().min(0).max(100),
      dependency_freshness: z.number().min(0).max(100),
      /**
       * Open security advisories. Null when not measured: no public API lists a project's open
       * advisories, so only curated seed records carry a number.
       */
      security_advisories_open: z.number().min(0).nullable().default(null),
      openssf_scorecard: z.number().min(0).max(10).optional().nullable(),
      /**
       * Provenance and quality for every Community Health signal. Kept inside the existing
       * `community_health` object so old readers keep working. The assessment is authoritative for
       * display and exports; the legacy fields above stay for compatibility.
       */
      assessment: communityHealthAssessmentSchema.optional()
    }),
    /**
     * A curator can record a real accessibility assessment. The assessment must carry a status,
     * WCAG target, scope, evidence URL and date; the repository's ACCESSIBILITY.md is not enough.
     */
    accessibility_assessment: accessibilityAssessmentSchema.optional(),
    maturity_scores: maturityScoresSchema.optional(),
    /** Whether maturity_scores were curated by a person or derived from the project's inputs. */
    maturity_scores_basis: z.enum(["curated", "derived"]).optional(),
    /** Null when accessibility has not been assessed; a band would imply an assessment. */
    accessibility_maturity: maturityBandSchema.nullable().optional(),
    sustainability_maturity: maturityBandSchema.optional(),
    procurement_readiness: maturityBandSchema.optional(),
    provenance: provenanceMapSchema,
    last_updated: z.string()
  })
  .transform((project) => {
    // A project that shipped its own maturity scores is curated; one that did not gets the
    // documented derivation. The basis is persisted so later refreshes know what they may update.
    const basis =
      project.maturity_scores_basis ?? (project.maturity_scores != null ? "curated" : "derived");
    const derived = deriveMaturityScores(project);

    return {
      ...project,
      categories: project.categories.length > 0 ? project.categories : [project.category],
      subcategories:
        project.subcategories.length > 0
          ? project.subcategories
          : project.subcategory
            ? [project.subcategory]
            : [],
      project_types:
        project.project_types.length > 0 ? project.project_types : [project.project_type],
      license_model:
        project.license_model ?? (project.licenses.length > 0 ? "open-source" : "unknown"),
      maturity_scores: basis === "curated" ? (project.maturity_scores ?? derived) : derived,
      maturity_scores_basis: basis,
      // Do not derive a band from a legacy numeric accessibility score. A band implies an
      // assessment, and no assessment exists unless a curator records one.
      accessibility_maturity: project.accessibility_maturity ?? null,
      sustainability_maturity:
        project.sustainability_maturity ??
        (project.sustainability_score >= 80
          ? "leading"
          : project.sustainability_score >= 65
            ? "mature"
            : project.sustainability_score >= 45
              ? "growing"
              : project.sustainability_score >= 25
                ? "emerging"
                : "nascent"),
      procurement_readiness:
        project.procurement_readiness ??
        (project.deployment_countries.length >= 8
          ? "leading"
          : project.deployment_countries.length >= 4
            ? "mature"
            : project.deployment_countries.length >= 2
              ? "growing"
              : project.deployment_countries.length >= 1
                ? "emerging"
                : "nascent")
    };
  });

export const organizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
  website: z.string().url().optional().or(z.literal("")),
  country: z.string(),
  city: z.string().optional().default(""),
  coordinates: z
    .object({
      lat: z.number(),
      lon: z.number()
    })
    .nullable()
    .default(null),
  associated_projects: z.array(z.string()).default([]),
  partnerships: z.array(z.string()).default([]),
  funders: z.array(z.string()).default([]),
  staff: z.array(z.string()).default([]),
  github_org: z.string().optional().default(""),
  linkedin: z.string().optional().default(""),
  governance_role: z.string().optional().default(""),
  /** Alternate names, including raw registry owner strings, for duplicate review and search. */
  aliases: z.array(z.string()).default([]),
  /** Stable external identifiers where verified; empty strings mean not recorded. */
  external_ids: z
    .object({
      wikidata: z.string().default(""),
      ror: z.string().default(""),
      lei: z.string().default(""),
      isni: z.string().default(""),
      opencorporates: z.string().default("")
    })
    .default({ wikidata: "", ror: "", lei: "", isni: "", opencorporates: "" }),
  provenance: provenanceMapSchema
});

export const personSchema = z.object({
  id: z.string(),
  name: z.string(),
  organization: z.string(),
  role: z.string(),
  public_profiles: z.array(z.string()).default([]),
  project_affiliations: z.array(z.string()).default([]),
  location: z.string().default(""),
  conference_connections: z.array(z.string()).default([]),
  standards_groups: z.array(z.string()).default([]),
  notes: z.string().default(""),
  relationship_strength: z.number().min(0).max(1),
  provenance: provenanceMapSchema
});

export const deploymentSchema = z.object({
  country: z.string(),
  government: z.string(),
  ministry: z.string(),
  project: z.string(),
  deployment_type: z.string(),
  implementation_partner: z.string(),
  deployment_status: z.enum(["planned", "pilot", "active", "retired"]),
  confidence: z.number().min(0).max(1).default(1),
  source: z.string().default("manual"),
  provenance: provenanceMapSchema
});

export const collectionStatusSchema = z.object({
  state: z.enum(COLLECTION_STATES),
  observedAt: z.string().nullable(),
  attemptedAt: z.string(),
  sourceUrl: z.string(),
  httpStatus: z.number().optional(),
  errorCode: z.string().optional(),
  retryAfter: z.string().optional(),
  method: z.string()
});

export const repositoryRoleSchema = z.enum([
  "core application",
  "frontend",
  "backend",
  "mobile application",
  "documentation",
  "deployment",
  "sdk",
  "auxiliary tooling",
  "unknown"
]);

export type RepositoryRole = z.infer<typeof repositoryRoleSchema>;

export const repositorySchema = z.object({
  platform: z.enum(["github", "gitlab"]),
  url: z.string().url(),
  /** Deterministic hint inferred from the repository name; curated data may override it later. */
  role: repositoryRoleSchema.default("unknown"),
  /** Last observation status for each collected metric. Values live in the typed fields above. */
  collection: z.record(z.string(), collectionStatusSchema).default({}),
  license: z.string().default(""),
  stars: z.number().min(0),
  forks: z.number().min(0),
  watchers: z.number().min(0),
  contributors: z.number().min(0),
  /** Non-bot contributor logins from the paginated contributors endpoint, for cross-repository deduplication. */
  contributor_logins: z.array(z.string()).default([]),
  /** Whether the contributors endpoint pagination was complete; null when not read. */
  contributors_complete: z.boolean().nullable().default(null),
  /** Whether the releases endpoint pagination was complete; null when not read. */
  releases_complete: z.boolean().nullable().default(null),
  /** Share of recent commits made by the most active contributor; null when not computed. */
  top_contributor_share: z.number().min(0).max(1).nullable().default(null),
  /** Commits by the most active non-bot author in the window; null when not computed. */
  top_contributor_commits: z.number().int().min(0).nullable().default(null),
  /** Commits by all non-bot authors in the 12-month window used for the share. */
  contributor_commit_total: z.number().int().min(0).nullable().default(null),
  /** Non-bot authors with at least one commit in that window. */
  contributor_sample_size: z.number().int().min(0).nullable().default(null),
  /** Contributors whose combined commits reach at least half of the window total. */
  contributors_for_half: z.number().int().min(1).nullable().default(null),
  /** Bot accounts excluded from the contributor sample. */
  bots_excluded: z.number().int().min(0).nullable().default(null),
  /** Open issues with no update since `stale_issue_cutoff`, from GitHub search. */
  stale_open_issue_count: z.number().int().min(0).nullable().default(null),
  /** Cutoff date used for the stale-issue count. */
  stale_issue_cutoff: z.string().nullable().default(null),
  /** Issues in the first-response sample that had a first non-author, non-bot comment. */
  issue_response_sample_size: z.number().int().min(0).nullable().default(null),
  /** Median hours to first response for the sample; null when no issue had a response. */
  issue_response_median_hours: z.number().min(0).nullable().default(null),
  /** How many recent issues were inspected for first response. */
  issue_response_issues_sampled: z.number().int().min(0).nullable().default(null),
  /** Sampled issues with no non-author, non-bot response. */
  issue_response_no_response: z.number().int().min(0).nullable().default(null),
  /** Bot comments excluded from the first-response sample. */
  issue_response_bots_excluded: z.number().int().min(0).nullable().default(null),
  /** Window used for the first-response sample. */
  issue_response_period_start: z.string().nullable().default(null),
  issue_response_period_end: z.string().nullable().default(null),
  /** Closure proportion among the sampled issues created in the period; not the all-time rate. */
  issue_closure_period_rate: z.number().min(0).max(1).nullable().default(null),
  issue_closure_period_closed: z.number().int().min(0).nullable().default(null),
  issue_closure_period_sampled: z.number().int().min(0).nullable().default(null),
  issue_closure_period_start: z.string().nullable().default(null),
  issue_closure_period_end: z.string().nullable().default(null),
  /** Packages with a purl in the GitHub dependency-graph SBOM. */
  sbom_package_count: z.number().int().min(0).nullable().default(null),
  /** Packages whose exact version has at least one OSV advisory. */
  vulnerable_dependency_packages: z.number().int().min(0).nullable().default(null),
  /** Unique OSV advisory ids across the SBOM packages. */
  vulnerable_dependency_advisories: z.number().int().min(0).nullable().default(null),
  /** When the SBOM and OSV scan was run. */
  dependency_scan_checked_at: z.string().nullable().default(null),
  open_issues: z.number().min(0),
  closed_issues: z.number().min(0),
  releases: z.number().min(0),
  latest_release: z.string().nullable().default(null),
  latest_commit: z.string().nullable().default(null),
  commit_frequency: z.number().min(0),
  release_frequency: z.number().min(0).default(0),
  bus_factor: z.number().min(0),
  governance_files: z.array(z.string()).default([]),
  /** GitHub fundingLinks (GitHub Sponsors, Open Collective, custom); null when not read. */
  funding_links: z
    .array(z.object({ platform: z.string().min(1), url: z.string().url() }))
    .nullable()
    .default(null),
  /** Whether GitHub Sponsors is enabled for the repository owner; null when not read. */
  has_sponsorships_enabled: z.boolean().nullable().default(null),
  code_of_conduct: z.boolean(),
  contributing_guidelines: z.boolean(),
  security_policy: z.boolean(),
  /** ACCESSIBILITY.md at the root, .github/ (.gitlab/) or docs/; null when not read. */
  accessibility_file: z.boolean().nullable().default(null),
  /** A docs/, documentation/ or doc/ folder at the root; null when not read. */
  docs_folder: z.boolean().nullable().default(null),
  /** Archived (read-only) on the forge; null when not read. */
  archived: z.boolean().nullable().default(null),
  /** Downloads of files attached to the 10 latest releases; null when not read (always on GitLab). */
  release_downloads: z.number().min(0).nullable().default(null),
  /** How many files are attached to those releases; null when not read. */
  release_assets: z.number().min(0).nullable().default(null),
  dependency_health: z.number().min(0).max(100).default(0),
  openssf_score: z.number().min(0).max(10).nullable().default(null),
  provenance: provenanceMapSchema
});

export const standardSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  website: z.string().url().optional().or(z.literal("")),
  steward_organizations: z.array(z.string()).default([]),
  related_projects: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  provenance: provenanceMapSchema
});

export const entityKindSchema = z.enum(["project", "organization", "standard"]);

export const relationshipSchema = z
  .object({
    source: z.string(),
    target: z.string(),
    /** New records should carry both endpoint kinds; legacy rows may omit them. */
    source_kind: entityKindSchema.optional(),
    target_kind: entityKindSchema.optional(),
    /** True only after a reviewer checked that the predicate direction is correct. */
    direction_reviewed: z.boolean().optional(),
    type: z.enum([
      "funded_by",
      "integrates_with",
      "implements",
      "aligned_with",
      "governed_by",
      "maintained_by",
      "deployed_in",
      "used_by",
      "sponsored_by",
      "participates_in"
    ]),
    strength: z.number().min(0).max(1).default(0.5),
    evidence: z.string().optional().default(""),
    confidence: z.number().min(0).max(1).default(0.8),
    provenance: provenanceMapSchema
  })
  .refine(
    (relationship) => (relationship.source_kind == null) === (relationship.target_kind == null),
    {
      message: "source_kind and target_kind must be provided together.",
      path: ["source_kind"]
    }
  );

export const atlasDatasetSchema = z.object({
  generated_at: z.string(),
  version: z.string(),
  sources: z.array(z.string()).default([]),
  projects: z.array(projectSchema).default([]),
  organizations: z.array(organizationSchema).default([]),
  people: z.array(personSchema).default([]),
  deployments: z.array(deploymentSchema).default([]),
  repositories: z.array(repositorySchema).default([]),
  relationships: z.array(relationshipSchema).default([]),
  standards: z.array(standardSchema).default([])
});

export const emptyAtlasDataset: AtlasDataset = {
  generated_at: "",
  version: "0.2.0",
  sources: [],
  projects: [],
  organizations: [],
  people: [],
  deployments: [],
  repositories: [],
  relationships: [],
  standards: []
};

export type Project = z.infer<typeof projectSchema>;
export type Organization = z.infer<typeof organizationSchema>;
export type Person = z.infer<typeof personSchema>;
export type Deployment = z.infer<typeof deploymentSchema>;
export type Repository = z.infer<typeof repositorySchema>;
export type Standard = z.infer<typeof standardSchema>;
export type Relationship = z.infer<typeof relationshipSchema>;
export type AtlasDataset = z.infer<typeof atlasDatasetSchema>;
