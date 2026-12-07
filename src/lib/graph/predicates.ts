import type { PredicateDefinition, PredicateDirection } from "./types.js";

const definition = (
  id: string,
  label: string,
  description: string,
  direction: PredicateDirection,
  sourceKinds: PredicateDefinition["sourceKinds"],
  targetKinds: PredicateDefinition["targetKinds"],
  evidenceGuidance: string
): PredicateDefinition => ({
  id,
  label,
  description,
  direction,
  sourceKinds,
  targetKinds,
  evidenceGuidance
});

/**
 * The controlled relationship vocabulary. A predicate is not a claim of compatibility,
 * partnership, conformance or endorsement; it is the shape of the recorded assertion.
 */
export const PREDICATES: Record<string, PredicateDefinition> = {
  aligned_with: definition(
    "aligned_with",
    "Aligned with",
    "A broad stated or inferred alignment. This is not evidence of integration, partnership or compatibility.",
    "symmetric",
    [],
    [],
    "A source that states the alignment; broad thematic overlap alone is weak evidence."
  ),
  integrates_with: definition(
    "integrates_with",
    "Integrates with",
    "A documented integration or interoperability path. The evidence should name the interface, data flow or deployment.",
    "directed",
    ["project"],
    ["project", "organization"],
    "A specific interface, data exchange, deployment or upstream/downstream integration."
  ),
  implements: definition(
    "implements",
    "Implements",
    "The source implements or is built on the target project or specification.",
    "directed",
    ["project"],
    ["project", "standard"],
    "A specification, dependency relationship or documented implementation."
  ),
  governed_by: definition(
    "governed_by",
    "Governed by",
    "The source project is governed or stewarded by the target organization.",
    "directed",
    ["project"],
    ["organization"],
    "A governance page, charter, foundation record or public stewardship statement."
  ),
  maintained_by: definition(
    "maintained_by",
    "Maintained by",
    "The source project is maintained by the target organization.",
    "directed",
    ["project"],
    ["organization"],
    "A maintainer page, repository ownership record or public support statement."
  ),
  funded_by: definition(
    "funded_by",
    "Funded by",
    "The source receives funding from the target organization.",
    "directed",
    ["project"],
    ["organization"],
    "A grant record, funding disclosure or public announcement."
  ),
  sponsored_by: definition(
    "sponsored_by",
    "Sponsored by",
    "The source receives sponsorship or hosted support from the target organization.",
    "directed",
    ["project"],
    ["organization"],
    "A sponsorship page or public statement that distinguishes sponsorship from governance."
  ),
  deployed_in: definition(
    "deployed_in",
    "Deployed in",
    "The source is deployed in the target country or jurisdiction. Country entities are not yet modelled; this predicate is reserved.",
    "directed",
    ["project"],
    [],
    "A deployment record with a country and date, not a general availability claim."
  ),
  used_by: definition(
    "used_by",
    "Used by",
    "The source is used by the target project or organization. Usage is not governance or endorsement.",
    "directed",
    ["project", "standard"],
    ["project", "organization"],
    "A deployment, case study or public adopter statement."
  ),
  participates_in: definition(
    "participates_in",
    "Participates in",
    "The source participates in the target standard, community or framework.",
    "directed",
    ["project", "organization"],
    ["standard", "organization"],
    "A membership, implementation or participation record; not a conformance claim."
  )
};

export function predicateFor(type: string): PredicateDefinition | undefined {
  return PREDICATES[type];
}
