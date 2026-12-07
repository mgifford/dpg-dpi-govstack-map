import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { format, resolveConfig } from "prettier";

export async function readJsonFile<T>(filePath: string): Promise<T> {
  const raw = await readFile(filePath, "utf8");
  return JSON.parse(raw) as T;
}

export interface WriteJsonOptions {
  /** Write one line instead of Prettier formatting. Used for the large generated datasets. */
  compact?: boolean;
}

/**
 * Write JSON. Small files are Prettier-formatted (so `npm run format` passes as written). Large
 * generated datasets can opt into compact output; every field, including nulls, is kept so the
 * canonical dataset and the public API describe exactly the same snapshot.
 */
export async function writeJsonFile(
  filePath: string,
  data: unknown,
  options: WriteJsonOptions = {}
): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  if (options.compact) {
    await writeFile(filePath, `${JSON.stringify(data)}\n`, "utf8");
    return;
  }
  const config = (await resolveConfig(filePath)) ?? {};
  const formatted = await format(JSON.stringify(data), { ...config, parser: "json" });
  await writeFile(filePath, formatted, "utf8");
}

export function nowIso(): string {
  return new Date().toISOString();
}
