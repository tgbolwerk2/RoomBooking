/**
 * Writes templates/crm/sample-data.json into the CRM file's persistent data
 * (name SampleData, instance crm), where the file's Load Sample Data script
 * reads it, then reads it back from a fresh `filemaker` process and checks it
 * byte for byte. The file is the `adk.json` target of the app's file.
 *
 * Run by `pnpm sample:push`, and by `pnpm build:deploy` after the deploy.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";

const APP = "crm";
const KEY = "SampleData";
const root = path.resolve(import.meta.dirname, "../../..");
const samplePath = path.join(root, "templates/crm/sample-data.json");

const manifest = JSON.parse(readFileSync(path.join(root, "adk.json"), "utf-8"));
const fileKey = manifest.apps?.[APP]?.file;
const file = manifest.files?.[fileKey];
if (!file?.target) {
  throw new Error(`adk.json has no target for the ${APP} app's file.`);
}

const installed = path.join(
  homedir(),
  "Library/Application Support/ADK/fm-cli/fm-cli"
);
const cli = existsSync(installed) ? installed : "filemaker";
const credentials = file.username
  ? [`--username=${file.username}`, "--keychain", "--prompt"]
  : [];

const sample = readFileSync(samplePath, "utf-8");
// Fail here, not in FileMaker, if the file is not JSON.
JSON.parse(sample);

const run = (ops) => {
  const dir = mkdtempSync(path.join(tmpdir(), "crm-sample-"));
  const opsPath = path.join(dir, "ops.ndjson");
  try {
    writeFileSync(
      opsPath,
      `${ops.map((op) => JSON.stringify(op)).join("\n")}\n`
    );
    // Results come on stdout; the closing summary on stderr.
    const { stderr, stdout } = spawnSync(
      cli,
      [`--file=${file.target}`, ...credentials, opsPath],
      { encoding: "utf-8", maxBuffer: 64 * 1024 * 1024 }
    );
    const output = `${stdout}${stderr}`;
    const lines = output
      .split("\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line));
    const summary = lines.find((line) => line.type === "summary");
    if (!summary || summary.errors !== 0 || summary.rolledBack) {
      throw new Error(`filemaker reported a problem:\n${output}`);
    }
    return lines;
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
};

run([{ instance: APP, key: KEY, op: "update:persistentData", value: sample }]);

// A second process: the read is from the file, not from the write's run.
const read = run([{ instance: APP, key: KEY, op: "read:persistentData" }]).find(
  (line) => line.op === "read:persistentData"
);
const stored = read?.result?.value;
if (stored !== sample) {
  throw new Error(
    `The stored ${KEY} (${APP}) does not match ${samplePath} byte for byte.`
  );
}
console.log(
  `Pushed ${samplePath} to ${KEY} (${APP}) in ${file.target}: ${Buffer.byteLength(sample)} bytes, read back identical.`
);
