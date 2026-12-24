import { execFileSync } from "node:child_process";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const secretPatterns = [
  [
    "private environment assignment",
    /\b(?:VITE_[A-Z0-9_]*(?:API_?KEY|SECRET|TOKEN|PASSWORD|PRIVATE_?KEY|SERVICE_ROLE|DEMO_CODE)[A-Z0-9_]*|DEMO_CODE|SARVAM_API_KEY|SUPABASE_DB_PASSWORD|SUPABASE_SERVICE_ROLE_KEY)\b["']?\s*[:=]\s*(?:"[^"\r\n]+"|'[^'\r\n]+'|[A-Z0-9][A-Z0-9_./+=-]{7,})/i,
  ],
  [
    "GitHub token",
    /\b(?:gh[pousr]_[a-z0-9]{36,}|github_pat_[a-z0-9_]{40,})\b/i,
  ],
  ["AWS access key", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ["Supabase secret key", /\bsb_secret_[a-z0-9_-]{20,}\b/i],
  ["PEM private key", /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
];

const bundle = process.argv.includes("--bundle");
if (bundle && !lstatSync("dist/index.html").isFile()) {
  throw new Error("Missing built index.html");
}

function gitPaths(...args) {
  return execFileSync("git", [...args, "-z"], { encoding: "utf8" })
    .split("\0")
    .filter(Boolean);
}

function findSecret(contents) {
  return secretPatterns.find(([, pattern]) => pattern.test(contents));
}

const files = bundle
  ? readdirSync("dist", { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
  : gitPaths("ls-files", "--cached", "--others", "--exclude-standard");

const staged = new Set(
  bundle
    ? []
    : gitPaths(
        "diff",
        "--cached",
        "--name-only",
        "--no-renames",
        "--diff-filter=AMT",
        "--ignore-submodules=all",
      ),
);

for (const file of new Set(files)) {
  if (/(?:^|\/)\.env(?:\.|$)/.test(file)) {
    console.error("Environment file must stay local:", JSON.stringify(file));
    process.exitCode = 1;
    continue;
  }

  let match;
  if (lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    match = findSecret(readFileSync(file, "utf8"));
  }

  if (!match && staged.has(file)) {
    const contents = execFileSync("git", ["cat-file", "blob", ":0:" + file], {
      encoding: "utf8",
      maxBuffer: Infinity,
    });
    match = findSecret(contents);
  }
  if (match) {
    console.error("Possible " + match[0] + " in " + JSON.stringify(file));
    process.exitCode = 1;
  }
}
