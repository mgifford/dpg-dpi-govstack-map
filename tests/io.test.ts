import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { check, resolveConfig } from "prettier";
import { afterAll, describe, expect, it } from "vitest";
import { writeJsonFile } from "../scripts/lib/io";

// Inside the project, so the project's Prettier config applies; *.tmp.json here is gitignored.
const file = path.resolve("public/api/io-test.tmp.json");

describe("writeJsonFile", () => {
  afterAll(() => rm(file, { force: true }));

  it("writes JSON that passes the project's format check", async () => {
    // A number array long enough that an 80- and a 100-character width wrap it differently.
    const data = { weights: Array.from({ length: 60 }, (_, i) => i + 0.125) };
    await writeJsonFile(file, data);
    const config = await resolveConfig(file);
    expect(config?.printWidth).toBe(100);
    expect(await check(await readFile(file, "utf8"), { ...config, parser: "json" })).toBe(true);
  });
});
