#!/usr/bin/env node
/** Pack the exact whiteboard SDK set consumed by ClassChat. Never publish from this command. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const destination = resolve(process.argv[2] ?? "dist/sdk");
const packages = ["engine", "collab-client", "react"];
const release = {};
mkdirSync(destination, { recursive: true });

for (const name of packages) {
  const cwd = join(root, "packages", name);
  const source = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
  assert.equal(source.name, `@benny2744/${name}`);
  const filename = `${name}-${source.version}.tgz`;
  const path = join(destination, filename);
  execFileSync("pnpm", ["run", "build"], { cwd, stdio: "inherit" });
  execFileSync("pnpm", ["pack", "--out", path, "--json"], { cwd });

  // Check what consumers install, including pnpm's workspace and publishConfig rewrites.
  const packed = JSON.parse(execFileSync("tar", ["-xOf", path, "package/package.json"], { encoding: "utf8" }));
  assert.equal(packed.name, source.name);
  assert.equal(packed.version, source.version);
  const files = new Set(execFileSync("tar", ["-tzf", path], { encoding: "utf8" }).split("\n"));
  for (const entry of ["types", "default"]) {
    const target = packed.exports["."][entry];
    assert.ok(target.startsWith("./dist/") && files.has("package/" + target.slice(2)), `Missing ${entry} in ${filename}`);
  }
  for (const [dependency, specifier] of Object.entries(source.dependencies ?? {})) {
    if (!specifier.startsWith("workspace:")) continue;
    assert.ok(release[dependency], `Missing SDK dependency ${dependency}`);
    assert.equal(packed.dependencies[dependency], release[dependency].version, `${name} requires a different ${dependency}`);
  }
  const integrity = "sha512-" + createHash("sha512").update(readFileSync(path)).digest("base64");
  release[source.name] = { version: source.version, filename, integrity };
}
writeFileSync(join(destination, "sdk.json"), JSON.stringify(release, null, 2) + "\n");
console.log(`Verified ${packages.length} packages in ${destination}`);
