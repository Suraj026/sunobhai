import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";
import { afterEach, beforeEach, expect, test } from "vitest";

const scanner = fileURLToPath(new URL("./check-secrets.mjs", import.meta.url));
let directory;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "sunobhai-secrets-"));
  mkdirSync(join(directory, "dist", "assets"), { recursive: true });
  writeFileSync(join(directory, "dist", "index.html"), "<!doctype html>");
});

afterEach(() => rmSync(directory, { recursive: true, force: true }));

test.each([
  [
    "private Vite assignment",
    ["VITE_", "SARVAM_API_KEY", "=", "synthetic-fake-value"],
  ],
  ["GitHub token", ["ghp", "_", "a".repeat(36)]],
  ["AWS access key", ["AK", "IA", "A".repeat(16)]],
  ["Supabase secret key", ["sb", "_secret_", "a".repeat(30)]],
  ["PEM private key", ["-----BEGIN ", "PRIVATE KEY-----"]],
])("rejects a %s without printing the value", (_label, parts) => {
  const credential = parts.join("");
  writeFileSync(join(directory, "dist", "assets", "app.js"), credential);

  const result = spawnSync(process.execPath, [scanner, "--bundle"], {
    cwd: directory,
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(
    JSON.stringify(join("dist", "assets", "app.js")),
  );
  expect(result.stderr).not.toContain(credential);
});

test("accepts a bundle with public configuration", () => {
  writeFileSync(
    join(directory, "dist", "assets", "app.js"),
    'const VITE_SUPABASE_URL = "https://example.supabase.co";',
  );

  const result = spawnSync(process.execPath, [scanner, "--bundle"], {
    cwd: directory,
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
});
