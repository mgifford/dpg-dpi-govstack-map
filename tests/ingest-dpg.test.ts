import { describe, expect, it } from "vitest";
import { dpgOwnerIdentity } from "../scripts/ingest-dpg";

describe("DPG owner normalization", () => {
  it("uses the reviewed name for a known GitHub owner", () => {
    expect(
      dpgOwnerIdentity({
        ownerName:
          "Accountable Entity: The intellectual property and copyright of the software code and content are owned by the original core creators.",
        sourceURL: "https://github.com/fireform-core/fireform"
      })
    ).toEqual({ id: "fireform-core", name: "FireForm" });
  });

  it("keeps a normal owner name", () => {
    expect(
      dpgOwnerIdentity({
        ownerName: "Drupal Association",
        sourceURL: "https://github.com/drupal/drupal"
      })
    ).toEqual({ id: "drupal-association", name: "Drupal Association" });
  });

  it("does not invent an organization from a licence paragraph without a repository owner", () => {
    expect(
      dpgOwnerIdentity({
        ownerName:
          "Accountable Entity: The intellectual property and copyright of the software code and content are owned by the original core creators."
      })
    ).toBeNull();
  });
});
