import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(join(root, "orca/package.json"));
const asar = require("@electron/asar");
const source = process.argv[2] ?? join(process.env.HOME, "Applications/CodexWorkbench.app");
const reportPath = resolve(process.argv[3] ?? join(root, "build/keychain-validation/e2e.json"));
const sandbox = mkdtempSync("/tmp/wbk-keychain-");
const bundle = join(sandbox, "CodexWorkbench.app");
const resources = join(bundle, "Contents/Resources");
const archive = join(resources, "app.asar");
const extracted = join(sandbox, "extracted");
const data = join(sandbox, "data");
const probePath = join(data, "probe.json");
const stopPath = join(data, "stop");
const logPath = join(sandbox, "app.log");
const report = { source, sandbox, rounds: [] };
const environment = Object.fromEntries(
  Object.entries(process.env).filter(
    ([key]) =>
      !key.startsWith("ORCA_") &&
      !key.startsWith("CODEX_") &&
      !key.startsWith("ELECTRON_") &&
      key !== "NODE_OPTIONS",
  ),
);
Object.assign(environment, {
  ORCA_BACKGROUND_LAUNCH: "1",
  CODEX_WORKBENCH_DATA_DIR: data,
  ORCA_USER_DATA_PATH: join(data, "orca"),
  CODEX_WORKBENCH_DISABLE_CLI_OVERRIDE: "1",
  HOME: join(sandbox, "home"),
  XDG_CONFIG_HOME: join(sandbox, "home/.config"),
  CLAUDE_CONFIG_DIR: join(sandbox, "home/.claude"),
});
let child;

function securityAgentPids() {
  return execFileSync("/bin/ps", ["-axo", "pid=,comm="], { encoding: "utf8" })
    .split("\n")
    .filter((line) => /SecurityAgent|CoreServicesUIAgent/.test(line))
    .map((line) => line.trim());
}

const probe = `
;(() => {
  const { app, safeStorage, session, BrowserWindow } = require('electron')
  const fs = require('node:fs')
  const path = require('node:path')
  const directory = process.env.CODEX_WORKBENCH_DATA_DIR
  if (!directory || !directory.startsWith(${JSON.stringify(sandbox)})) throw new Error('Unisolated probe')
  let result
  app.whenReady().then(async () => {
    if (!app.commandLine.hasSwitch('use-mock-keychain')) throw new Error('Mock switch missing')
    if (!safeStorage.isEncryptionAvailable()) throw new Error('Encryption unavailable')
    const cipherFile = path.join(directory, 'cipher.bin')
    const value = '隔离持久化 roundtrip 2026-12-03'
    const browser = session.fromPartition('persist:keychain-regression')
    let operation
    if (fs.existsSync(cipherFile)) {
      if (safeStorage.decryptString(fs.readFileSync(cipherFile)) !== value) throw new Error('Cipher mismatch')
      const cookies = await browser.cookies.get({ url: 'https://keychain-regression.invalid/' })
      if (!cookies.some(c => c.name === 'persisted' && c.value === 'cookie-roundtrip')) throw new Error('Cookie mismatch')
      operation = 'read'
    } else {
      fs.writeFileSync(cipherFile, safeStorage.encryptString(value), { mode: 0o600 })
      await browser.cookies.set({ url: 'https://keychain-regression.invalid/', name: 'persisted', value: 'cookie-roundtrip', expirationDate: Date.now()/1000 + 86400, secure: true, httpOnly: true })
      operation = 'write'
    }
    await browser.cookies.flushStore()
    result = { pid: process.pid, operation, encryptionAvailable: true, mock: true, passwordStore: app.commandLine.getSwitchValue('password-store'), cipherHex: fs.readFileSync(cipherFile).toString('hex'), cookies: await browser.cookies.get({ url: 'https://keychain-regression.invalid/' }), userData: app.getPath('userData'), maxVisibleWindows: 0 }
    fs.writeFileSync(path.join(directory, 'probe.json'), JSON.stringify(result))
  }).catch(error => fs.writeFileSync(path.join(directory, 'probe-error.txt'), String(error.stack)))
  setInterval(() => {
    if (result) {
      result.maxVisibleWindows = Math.max(result.maxVisibleWindows, BrowserWindow.getAllWindows().filter(w => w.isVisible()).length)
      fs.writeFileSync(path.join(directory, 'probe.json'), JSON.stringify(result))
    }
    if (fs.existsSync(path.join(directory, 'stop'))) app.quit()
  }, 200).unref()
})();
`;

async function waitFor(predicate, description, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    if (await predicate()) return;
    if (child?.exitCode !== null && child?.exitCode !== undefined)
      throw new Error(`App exited ${child.exitCode}: ${description}`);
    await delay(250);
  }
  throw new Error(`Timed out: ${description}`);
}

async function stop() {
  if (!child || child.exitCode !== null) return;
  writeFileSync(stopPath, "");
  for (let i = 0; i < 80 && child.exitCode === null; i++) await delay(250);
  if (child.exitCode === null) child.kill("SIGTERM");
  for (let i = 0; i < 20 && child.exitCode === null; i++) await delay(250);
  assert.notEqual(child.exitCode, null, "Isolated app must exit before re-signing");
  child = undefined;
}

async function cleanup() {
  await stop();
  const labels = execFileSync("/bin/launchctl", ["list"], { encoding: "utf8" })
    .split("\n")
    .map((line) => line.trim().split(/\s+/)[2])
    .filter(Boolean);
  const hashes = [join(data, "orca"), join("/private", data, "orca")].map((path) =>
    createHash("sha256").update(path).digest("hex").slice(0, 16),
  );
  for (const label of labels.filter((label) =>
    hashes.some((hash) => label.startsWith(`com.stablyai.orca.terminal.${hash}.v`)),
  )) {
    const service = `gui/${process.getuid()}/${label}`;
    const job = spawnSync("/bin/launchctl", ["print", service], { encoding: "utf8" });
    assert.ok(
      job.stdout.includes(`program = ${sandbox}/`) ||
        job.stdout.includes(`program = /private${sandbox}/`),
      "Only retire this sandbox daemon",
    );
    execFileSync("/bin/launchctl", ["bootout", service]);
  }
  const ownProcesses = () =>
    execFileSync("/bin/ps", ["-axo", "pid=,command="], { encoding: "utf8" })
      .split("\n")
      .map((line) => /^\s*(\d+)\s+(.+)$/.exec(line))
      .filter(Boolean)
      .filter(
        (match) => match[2].startsWith(`${sandbox}/`) || match[2].startsWith(`/private${sandbox}/`),
      )
      .map((match) => Number(match[1]));
  for (const pid of ownProcesses()) {
    try {
      process.kill(pid, "SIGTERM");
    } catch (error) {
      if (error.code !== "ESRCH") throw error;
    }
  }
  for (let i = 0; i < 40 && ownProcesses().length; i++) await delay(250);
  report.remainingIsolatedPids = ownProcesses();
  assert.deepEqual(report.remainingIsolatedPids, []);
}

async function packAndSign(round) {
  appendFileSync(
    join(extracted, "out/main/index.js"),
    `\n// keychain-regression-generation-${round}\n`,
  );
  rmSync(archive, { force: true });
  rmSync(`${archive}.unpacked`, { recursive: true, force: true });
  await asar.createPackageWithOptions(extracted, archive, { unpack: "**/*" });
  const hash = createHash("sha256").update(asar.getRawHeader(archive).headerString).digest("hex");
  execFileSync("python3", [
    "-c",
    'import plistlib,sys; p=sys.argv[1]; d=plistlib.load(open(p,"rb")); d["ElectronAsarIntegrity"]["Resources/app.asar"]["hash"]=sys.argv[2]; plistlib.dump(d,open(p,"wb"))',
    join(bundle, "Contents/Info.plist"),
    hash,
  ]);
  execFileSync("/usr/bin/codesign", ["--force", "--sign", "CodexWorkbench Local Signing", bundle], {
    stdio: "pipe",
    timeout: 120000,
  });
  execFileSync("/usr/bin/codesign", ["--verify", "--deep", "--strict", bundle], { stdio: "pipe" });
  const result = spawnSync("/usr/bin/codesign", ["-dv", "--verbose=4", bundle], {
    encoding: "utf8",
  });
  assert.equal(result.status, 0);
  return result.stderr;
}

try {
  assert.equal(process.platform, "darwin");
  assert.ok(
    existsSync(join(root, "orca/out/main/index.js")),
    "Build the modified main entry first",
  );
  execFileSync("/bin/cp", ["-cR", source, bundle]);
  asar.extractAll(archive, extracted);
  rmSync(join(extracted, "out/main"), { recursive: true, force: true });
  cpSync(join(root, "orca/out/main"), join(extracted, "out/main"), { recursive: true });
  appendFileSync(join(extracted, "out/main/index.js"), probe);
  mkdirSync(data, { recursive: true, mode: 0o700 });
  mkdirSync(environment.HOME, { recursive: true, mode: 0o700 });
  const beforeAgents = securityAgentPids();
  for (let round = 1; round <= 2; round++) {
    const signature = await packAndSign(round);
    const cdhash = /^CDHash=(.+)$/m.exec(signature)?.[1];
    assert.ok(cdhash);
    assert.match(signature, /^TeamIdentifier=not set$/m);
    rmSync(probePath, { force: true });
    rmSync(stopPath, { force: true });
    const log = [];
    mkdirSync(dirname(reportPath), { recursive: true });
    const roundLog = join(dirname(reportPath), `e2e-round-${round}.log`);
    writeFileSync(roundLog, "");
    child = spawn(join(bundle, "Contents/MacOS/CodexWorkbench"), [], {
      env: environment,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const record = (chunk) => {
      log.push(String(chunk));
      appendFileSync(roundLog, chunk);
    };
    child.stdout.on("data", record);
    child.stderr.on("data", record);
    await waitFor(() => existsSync(probePath), "safeStorage and persistent Cookie probe");
    const result = JSON.parse(readFileSync(probePath, "utf8"));
    assert.equal(result.pid, child.pid);
    assert.equal(result.operation, round === 1 ? "write" : "read");
    assert.equal(result.userData, join(data, "orca"));
    let runtime;
    await waitFor(() => {
      try {
        const raw = execFileSync(join(resources, "bin/orca"), ["status", "--json"], {
          env: environment,
          encoding: "utf8",
          timeout: 5000,
          stdio: ["ignore", "pipe", "pipe"],
        });
        runtime = JSON.parse(raw);
        const state = runtime.result ?? runtime;
        return state.runtime?.state === "ready" && state.app?.pid === child.pid;
      } catch {
        return false;
      }
    }, "workbench runtime ready");
    await delay(300);
    Object.assign(result, JSON.parse(readFileSync(probePath, "utf8")));
    assert.equal(result.maxVisibleWindows, 0);
    const newAgents = securityAgentPids().filter((line) => !beforeAgents.includes(line));
    assert.deepEqual(newAgents, [], "No new system authorization agent");
    report.rounds.push({
      round,
      cdhash,
      ...result,
      runtimeReady: true,
      newAuthorizationAgents: newAgents,
    });
    await stop();
    writeFileSync(logPath, log.join(""));
    mkdirSync(dirname(reportPath), { recursive: true });
  }
  assert.notEqual(report.rounds[0].cdhash, report.rounds[1].cdhash);
  assert.equal(report.rounds[0].cipherHex, report.rounds[1].cipherHex);
  report.passed = true;
} catch (error) {
  report.error = String(error.stack);
  process.exitCode = 1;
} finally {
  await cleanup();
  rmSync(sandbox, { recursive: true, force: true });
  report.cleanedUp = !existsSync(sandbox);
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  console.log(JSON.stringify(report));
}
