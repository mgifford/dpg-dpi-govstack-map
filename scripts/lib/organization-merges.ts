/**
 * Curated organization merges. Each entry is a reviewed alias, not a fuzzy match. The canonical
 * record is the one with the curated website/coordinates/provenance; all other records are folded
 * into it and their IDs replaced in project, relationship, people and deployment references.
 */
export const ORGANIZATION_MERGES: {
  canonical: string;
  duplicates: string[];
  reason: string;
}[] = [
  {
    canonical: "openspp-association",
    duplicates: ["openspp"],
    reason: "OpenSPP Association and OpenSPP are the same association; same project."
  },
  {
    canonical: "opencrvs",
    duplicates: ["opencrvs-limited"],
    reason: "OpenCRVS and OpenCRVS Limited describe the same organization."
  },
  {
    canonical: "mifos-initiative",
    duplicates: ["the-mifos-initiative"],
    reason: "Definite-article and legal-name variants of the same initiative."
  },
  {
    canonical: "ushahidi-org",
    duplicates: ["ushahidi-inc"],
    reason: "Ushahidi and Ushahidi Inc. describe the same organization."
  },
  {
    canonical: "fao",
    duplicates: [
      "food-and-agriculture-organization-of-the-united-nations",
      "food-and-agriculture-organization-of-the-united-nations-fao"
    ],
    reason: "Name variants of the same UN agency."
  },
  {
    canonical: "norwegian-digitalisation-agency",
    duplicates: ["the-norwegian-digitalisation-agency"],
    reason: "Definite-article variant of the same Norwegian agency."
  },
  {
    canonical: "government-technology-agency-of-singapore",
    duplicates: ["government-technology-agency-singapore"],
    reason: "Comma/article variants of the same Singapore agency."
  },
  {
    canonical: "linux-foundation",
    duplicates: ["the-linux-foundation"],
    reason:
      "Definite-article variant; the United Kingdom country value needs correction separately."
  },
  {
    canonical: "niis",
    duplicates: ["nordic-institute-for-interoperability-solutions-niis"],
    reason: "Acronym and full-name variants of the same institute."
  },
  {
    canonical: "management-sciences-for-health",
    duplicates: ["management-sciences-for-health-msh"],
    reason: "Acronym and full-name variants of the same organization."
  },
  {
    canonical: "tattle-civic-tech",
    duplicates: ["tattle-civic-technologies-pvt-ltd"],
    reason: "Legal-suffix and full-name variants of the same organization."
  },
  {
    canonical: "bluesquare",
    duplicates: ["bluesquare-sa"],
    reason: "Legal-suffix variant of the same company."
  },
  {
    canonical: "egov-foundation",
    duplicates: ["egovernments-foundation"],
    reason: "Reviewed name variant; both refer to the eGovernments Foundation/eGov Foundation."
  }
];
