import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  buildSanitizedChildEnv,
  defaultProdDataDir,
  resolveDevDataDir
} from './workbench.mjs'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const root = resolve(scriptDir, '..')
const require = createRequire(import.meta.url)
const {
  DEFAULT_LOCAL_SIGNING_IDENTITY,
  parseCodeSigningIdentities,
  resolveMacSigningIdentity,
  selectPreferredIdentity
} = require('./signing.cjs')

test('parseCodeSigningIdentities parses valid and untrusted security output', () => {
  const sample = [
    '  1) 0123456789ABCDEF0123456789ABCDEF01234567 "Apple Development: demo@example.com (TEAM)"',
    '  2) FEDCBA9876543210FEDCBA9876543210FEDCBA98 "CodexWorkbench Local Signing" (CSSMERR_TP_NOT_TRUSTED)',
    '  3) AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA "CodexWorkbench Local Signing"',
    '     3 identities found'
  ].join('\n')
  const parsed = parseCodeSigningIdentities(sample)
  assert.equal(parsed.length, 3)
  assert.equal(parsed[0].status, null)
  assert.equal(parsed[1].status, 'CSSMERR_TP_NOT_TRUSTED')
  assert.equal(parsed[2].name, DEFAULT_LOCAL_SIGNING_IDENTITY)

  const preferred = selectPreferredIdentity(parsed)
  assert.ok(preferred)
  assert.equal(preferred.hash, 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')
})

test('selectPreferredIdentity skips untrusted local cert and falls back to valid Apple cert', () => {
  const sample = [
    '  1) 1111111111111111111111111111111111111111 "CodexWorkbench Local Signing" (CSSMERR_TP_NOT_TRUSTED)',
    '  2) 2222222222222222222222222222222222222222 "Developer ID Application: Example Corp (ABC123)"'
  ].join('\n')
  const preferred = selectPreferredIdentity(parseCodeSigningIdentities(sample))
  assert.ok(preferred)
  assert.equal(preferred.hash, '2222222222222222222222222222222222222222')
})

test('resolveMacSigningIdentity respects explicit env override including ad-hoc', () => {
  const adhoc = resolveMacSigningIdentity({ env: { CODEX_WORKBENCH_SIGN_IDENTITY: '-' } })
  assert.equal(adhoc.identity, '-')
  assert.equal(adhoc.isAdhoc, true)
  assert.equal(adhoc.source, 'env-adhoc')

  const custom = resolveMacSigningIdentity({
    env: { CODEX_WORKBENCH_SIGN_IDENTITY: 'Custom Dev Cert' }
  })
  assert.equal(custom.identity, 'Custom Dev Cert')
  assert.equal(custom.isAdhoc, false)
  assert.equal(custom.source, 'env')
})

test('setup_local_signing.py --status --json reports structured status', () => {
  if (process.platform !== 'darwin') return
  const out = execFileSync('python3', [resolve(root, 'scripts/setup_local_signing.py'), '--status', '--json'], {
    encoding: 'utf8'
  })
  const parsed = JSON.parse(out)
  assert.equal(parsed.certName, DEFAULT_LOCAL_SIGNING_IDENTITY)
  assert.equal(typeof parsed.ready, 'boolean')
  assert.ok(Array.isArray(parsed.validIdentities))
  assert.equal(typeof parsed.installedApp.exists, 'boolean')
})

test('fast_update.py --dry-run supports both fast-update and cli source-link modes', () => {
  if (process.platform !== 'darwin') return
  const fastOut = execFileSync('python3', [resolve(root, 'scripts/fast_update.py'), '--dry-run'], {
    encoding: 'utf8'
  })
  const fastPlan = JSON.parse(fastOut)
  assert.equal(fastPlan.mode, 'fast-update')
  assert.equal(fastPlan.only, 'all')

  const cliOut = execFileSync(
    'python3',
    [resolve(root, 'scripts/fast_update.py'), '--only', 'cli', '--link-source', '--dry-run'],
    { encoding: 'utf8' }
  )
  const cliPlan = JSON.parse(cliOut)
  assert.equal(cliPlan.mode, 'cli-source-link')
  assert.equal(cliPlan.restartsApp, false)
  assert.ok(cliPlan.overrideFile.endsWith('dev-cli-override.path'))

  const detachedOut = execFileSync(
    'python3',
    [resolve(root, 'scripts/fast_update.py'), '--detached-swap', '--dry-run'],
    { encoding: 'utf8' }
  )
  const detachedPlan = JSON.parse(detachedOut)
  assert.equal(detachedPlan.mode, 'detached-swap')
  assert.equal(detachedPlan.detachedSwap, true)
  assert.equal(detachedPlan.swapDelaySeconds, 2)
})

test('fast_update.py preserves only whitelisted proxy vars and excludes self session from working blockers', () => {
  if (process.platform !== 'darwin') return
  const out = execFileSync(
    'python3',
    [
      '-c',
      [
        'import json, os, sys',
        'sys.path.insert(0, "scripts")',
        'import fast_update as fu',
        'os.environ["HTTPS_PROXY"] = "socks5h://127.0.0.1:13659"',
        'os.environ["ORCA_BOT_TOOLS_TOKEN"] = "secret-must-never-leak"',
        'os.environ["CODEX_WORKBENCH_KEYCHAIN"] = "system"',
        'proxy = fu.capture_proxy_env(None)',
        'env = fu.desktop_environment(proxy)',
        'fu.cli_json = lambda *a, **k: {"agents": [',
        '  {"orcaSessionId": "self-1", "state": "working", "workspace": "orca研发 Bot"},',
        '  {"orcaSessionId": "other-2", "state": "done", "workspace": "工程实现 Bot"}',
        ']}',
        'b_self_only = fu.blocking_working_agents(ignore_session_id="self-1")',
        'fu.cli_json = lambda *a, **k: {"agents": [',
        '  {"orcaSessionId": "self-1", "state": "working", "workspace": "orca研发 Bot"},',
        '  {"orcaSessionId": "other-2", "state": "working", "workspace": "工程实现 Bot"}',
        ']}',
        'b_with_other = fu.blocking_working_agents(ignore_session_id="self-1")',
        'print(json.dumps({"proxy": proxy, "hasSecretInDesktopEnv": "ORCA_BOT_TOOLS_TOKEN" in env, "keychain": env.get("CODEX_WORKBENCH_KEYCHAIN"), "httpsProxyInDesktopEnv": env.get("HTTPS_PROXY"), "selfOnlyCount": len(b_self_only), "withOtherCount": len(b_with_other)}))'
      ].join('\n')
    ],
    { cwd: root, encoding: 'utf8' }
  )
  const res = JSON.parse(out)
  assert.equal(res.proxy.HTTPS_PROXY, 'socks5h://127.0.0.1:13659')
  assert.equal(res.proxy.ORCA_BOT_TOOLS_TOKEN, undefined)
  assert.equal(res.hasSecretInDesktopEnv, false)
  assert.equal(res.keychain, 'system')
  assert.equal(res.httpsProxyInDesktopEnv, 'socks5h://127.0.0.1:13659')
  assert.equal(res.selfOnlyCount, 0)
  assert.equal(res.withOtherCount, 1)
})

test('fast_update.py --cli-status --json reports structured CLI status', () => {
  if (process.platform !== 'darwin') return
  const out = execFileSync('python3', [resolve(root, 'scripts/fast_update.py'), '--cli-status', '--json'], {
    encoding: 'utf8'
  })
  const parsed = JSON.parse(out)
  assert.equal(typeof parsed.appLauncherSupportsBotOverride, 'boolean')
  assert.equal(typeof parsed.botsUseSourceCli, 'boolean')
  assert.ok(parsed.overrideFile.endsWith('dev-cli-override.path'))
})

test('darwin bin/orca supports hot-switching live bot CLI via out-of-bundle override file', () => {
  if (process.platform !== 'darwin') return
  const sandbox = mkdtempSync(join(tmpdir(), 'codex-cli-override-test-'))
  try {
    const appDir = join(sandbox, 'CodexWorkbench.app')
    const binDir = join(appDir, 'Contents', 'Resources', 'bin')
    const macosDir = join(appDir, 'Contents', 'MacOS')
    const packagedCliDir = join(appDir, 'Contents', 'Resources', 'app.asar.unpacked', 'out', 'cli')
    const sourceCliDir = join(sandbox, 'repo', 'orca', 'out', 'cli')
    const invalidCliDir = join(sandbox, 'repo', 'other')

    for (const dir of [binDir, macosDir, packagedCliDir, sourceCliDir, invalidCliDir]) {
      mkdirSync(dir, { recursive: true })
    }

    const launcher = join(binDir, 'orca')
    copyFileSync(resolve(root, 'orca/resources/darwin/bin/orca'), launcher)
    chmodSync(launcher, 0o755)

    // Stub the Electron executable with a node wrapper so bin/orca can execute CLI JS without booting Electron.
    const fakeElectron = join(macosDir, 'CodexWorkbench')
    writeFileSync(fakeElectron, `#!/usr/bin/env bash\nexec "${process.execPath}" "$@"\n`)
    chmodSync(fakeElectron, 0o755)

    writeFileSync(join(packagedCliDir, 'index.js'), 'console.log("PACKAGED_CLI")\n')
    const sourceCliEntry = join(sourceCliDir, 'index.js')
    writeFileSync(sourceCliEntry, 'console.log("SOURCE_CLI")\n')
    const invalidCliEntry = join(invalidCliDir, 'evil.js')
    writeFileSync(invalidCliEntry, 'console.log("INVALID_CLI")\n')

    const overrideFile = join(sandbox, 'dev-cli-override.path')
    const runLauncher = (extraEnv = {}) =>
      execFileSync(launcher, ['--version'], {
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          ORCA_CLI_COMMAND: launcher,
          CODEX_WORKBENCH_CLI_OVERRIDE_FILE: overrideFile,
          ...extraEnv
        }
      }).trim()

    // 1. Default without override file uses packaged CLI.
    assert.equal(runLauncher(), 'PACKAGED_CLI')

    // 2. Writing override file switches immediately without touching the .app bundle.
    writeFileSync(overrideFile, `${sourceCliEntry}\n`)
    assert.equal(runLauncher(), 'SOURCE_CLI')

    // 3. Explicit disable flag falls back safely to packaged CLI.
    assert.equal(runLauncher({ CODEX_WORKBENCH_DISABLE_CLI_OVERRIDE: '1' }), 'PACKAGED_CLI')

    // 4. Rejects paths not ending in /out/cli/index.js and falls back safely.
    writeFileSync(overrideFile, `${invalidCliEntry}\n`)
    assert.equal(runLauncher(), 'PACKAGED_CLI')

    // 5. Missing target file falls back safely without breaking bots.
    writeFileSync(overrideFile, `${join(sandbox, 'missing', 'out', 'cli', 'index.js')}\n`)
    assert.equal(runLauncher(), 'PACKAGED_CLI')

    // 6. Removing override restores packaged CLI immediately.
    writeFileSync(overrideFile, `${sourceCliEntry}\n`)
    assert.equal(runLauncher(), 'SOURCE_CLI')
    rmSync(overrideFile)
    assert.equal(runLauncher(), 'PACKAGED_CLI')
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('seed_dev_state.py clones SQLite WAL snapshot read-only, remaps paths, strips locks, and disables background jobs', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'codex-dev-seed-test-'))
  try {
    const sourceRoot = join(sandbox, 'prod-CodexExpressionClient')
    const targetRoot = join(sandbox, 'dev-state')
    const fixtureScript = `
import json, os, sqlite3
from pathlib import Path

source_root = Path(${JSON.stringify(sourceRoot)})
orca = source_root / "orca"
prof = orca / "profiles" / "local-default"
prof.mkdir(parents=True, exist_ok=True)

# 1. Profile index (cloud-linked in prod)
(orca / "orca-profile-index.json").write_text(json.dumps({
    "schemaVersion": 1,
    "activeProfileId": "local-default",
    "profiles": [{
        "id": "local-default",
        "name": "Personal",
        "avatar": {"kind": "initials", "initials": "P", "color": "neutral"},
        "kind": "cloud-linked",
        "createdAt": 1,
        "updatedAt": 2,
        "lastOpenedAt": 3,
        "cloud": {"userId": "u1", "email": "demo@example.com"}
    }]
}), encoding="utf-8")

# 2. profile-state.db in WAL mode with uncheckpointed WAL writes
pstate = prof / "profile-state.db"
c = sqlite3.connect(str(pstate))
c.execute("PRAGMA journal_mode=WAL")
c.execute("PRAGMA wal_autocheckpoint=0")
c.execute("CREATE TABLE profile_state_meta (key TEXT PRIMARY KEY, value TEXT)")
c.execute("CREATE TABLE profile_state_documents (domain TEXT PRIMARY KEY, payload TEXT NOT NULL, domain_version INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 1, content_hash TEXT NOT NULL)")
c.execute("CREATE TABLE profile_state_document_parts_meta (domain TEXT PRIMARY KEY, domain_version INTEGER NOT NULL DEFAULT 1, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL DEFAULT 1, content_hash TEXT NOT NULL, legacy_revision INTEGER)")
c.execute("CREATE TABLE profile_state_document_parts (domain TEXT NOT NULL, part_key TEXT NOT NULL, ordinal INTEGER NOT NULL DEFAULT 1, payload TEXT NOT NULL, content_hash TEXT NOT NULL, PRIMARY KEY (domain, part_key))")
c.execute("CREATE TABLE profile_state_automation_runs_meta (domain TEXT PRIMARY KEY, presence TEXT NOT NULL, domain_version INTEGER NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, content_hash TEXT NOT NULL)")
c.execute("CREATE TABLE profile_state_automation_runs (run_id TEXT PRIMARY KEY, ordinal INTEGER NOT NULL, payload TEXT NOT NULL, content_hash TEXT NOT NULL, revision INTEGER NOT NULL, updated_at INTEGER NOT NULL)")
c.execute("INSERT INTO profile_state_meta VALUES ('profile_id', 'local-default')")
import hashlib
def h(s): return hashlib.sha256(s.encode("utf-8")).hexdigest()
docs = {
    "projects": [{"id": "p1", "displayName": "Ai-delivery"}],
    "projectGroups": [{"id": "pg1", "name": "Bots", "parentPath": str(orca / "bots")}],
    "folderWorkspaces": [
        {"id": "fw1", "name": "Orca研发群", "folderPath": str(orca / "bots" / "group-orca")},
        {"id": "fw2", "name": "项目管理 Bot", "folderPath": str(orca / "bots" / "bot-8")},
    ],
    "bots": [
        {"id": "b1", "name": "项目管理 Bot", "folder": "bot-8", "agent": "codex"},
        {"id": "b2", "name": "评审验收 Bot", "folder": "bot-13", "agent": "codex", "lookAround": {"on": True, "every": "every-2h", "weekdaysOnly": False, "focus": "PR"}, "tidyUp": {"on": True, "every": "week"}},
    ],
    "automations": [{"id": "auto1", "cron": "*/5 * * * *", "enabled": True}],
    "automationRuns": [{"id": "run1"}],
    "workspaceSession": {"activeWorktreeId": str(orca / "bots" / "bot-8")},
    "settings": {"botsEnabled": True, "aiVaultSearch": {"enabled": True}},
}
for k, v in docs.items():
    p_str = json.dumps(v, ensure_ascii=False)
    c.execute("INSERT INTO profile_state_documents (domain, payload, content_hash) VALUES (?, ?, ?)", (k, p_str, h(p_str)))
ws_part_payload = json.dumps({"path": str(orca / "bots" / "bot-8")})
wt_part_payload = json.dumps({"dir": str(orca / "bots" / "bot-8")})
c.execute("INSERT INTO profile_state_document_parts_meta (domain, content_hash) VALUES ('workspaceSession', ?)", (h(ws_part_payload),))
c.execute("INSERT INTO profile_state_document_parts (domain, part_key, payload, content_hash) VALUES ('workspaceSession', 'k1', ?, ?)", (ws_part_payload, h(ws_part_payload)))
c.execute("INSERT INTO profile_state_document_parts (domain, part_key, payload, content_hash) VALUES ('worktreeMeta', 'w1', ?, ?)", (wt_part_payload, h(wt_part_payload)))
c.execute("INSERT INTO profile_state_automation_runs_meta VALUES ('automationRuns', 'array', 1, 2, 100, ?)", (h("[]"),))
c.execute("INSERT INTO profile_state_automation_runs VALUES ('r1', 1, '{}', ?, 2, 100)", (h("{}"),))
c.commit()
# Keep WAL active by not closing until after we verify WAL file exists; keep -wal & -shm by copying or leaving open?
# Leave connection open in a helper? No: wal_autocheckpoint=0 + commit writes to -wal, and on close SQLite checkpoints only if last conn.
# To simulate a live WAL with uncheckpointed data in -wal + -shm, open a second connection while first commits!
c_hold = sqlite3.connect(str(pstate))
c_hold.execute("BEGIN")
c_hold.execute("SELECT COUNT(*) FROM profile_state_documents").fetchone()
new_proj = json.dumps([{"id": "p1", "displayName": "Ai-delivery"}, {"id": "p2", "displayName": "codex-expression-client"}])
c.execute("UPDATE profile_state_documents SET payload = ?, content_hash = ? WHERE domain = 'projects'", (new_proj, h(new_proj)))
c.commit()
# Copy live db+wal+shm snapshot via OS file copy to keep uncheckpointed -wal intact after closing
import shutil
live_dir = source_root / "_tmp_live"
live_dir.mkdir()
for suf in ("", "-wal", "-shm"):
    src_f = Path(f"{pstate}{suf}")
    if src_f.exists():
        shutil.copy2(src_f, live_dir / src_f.name)
c_hold.rollback()
c_hold.close()
c.close()
for suf in ("", "-wal", "-shm"):
    f = live_dir / f"{pstate.name}{suf}"
    if f.exists():
        shutil.move(str(f), f"{pstate}{suf}")
live_dir.rmdir()

(prof / "profile-state.db.authority").write_text("sqlite\\n", encoding="utf-8")
(prof / "account-session.json.enc").write_bytes(b"secret-prod-session")

# 3. matter-collection.sqlite (WAL) + bootstrap + media + files
mcoll = prof / "matter-collection.sqlite"
mc = sqlite3.connect(str(mcoll))
mc.execute("PRAGMA journal_mode=WAL")
mc.execute("CREATE TABLE collection_config (id INTEGER PRIMARY KEY, payload TEXT NOT NULL)")
mc.execute("CREATE TABLE collection_messages (profile TEXT, message_key TEXT, payload TEXT, processed INTEGER, sent_at INTEGER)")
mc.execute("CREATE TABLE collection_matters (profile TEXT, id TEXT, payload TEXT)")
mc.execute("CREATE TABLE collection_message_retries (profile TEXT, message_key TEXT, attempts INTEGER, retry_at INTEGER, last_error TEXT)")
mc.execute("INSERT INTO collection_config VALUES (1, ?)", (json.dumps({
    "profile": "corp:123",
    "identity": "测试用户",
    "enabled": True,
    "intervalMinutes": 30,
    "startAt": 1700000000000,
    "sources": [{"id": "cid1", "name": "测试研发群", "kind": "group", "scheduled": True, "realtime": True}],
}, ensure_ascii=False),))
mc.execute("INSERT INTO collection_messages VALUES ('corp:123', 'm1', ?, 1, 1700000001000)", (json.dumps({"excerpt": "请处理测试文档"}, ensure_ascii=False),))
mc.execute("INSERT INTO collection_matters VALUES ('corp:123', 'mat1', ?)", (json.dumps({"id": "mat1", "title": "修复邮箱文件下载", "status": "pending"}, ensure_ascii=False),))
mc.execute("INSERT INTO collection_message_retries VALUES ('corp:123', 'm1', 1, 1700000005000, 'err')")
mc.commit()
mc.close()

(prof / "matter-collection-bootstrap.json").write_text(json.dumps({
    "profile": "corp:123",
    "enabled": True,
    "sources": [{"id": "cid1", "name": "测试研发群", "kind": "group", "scheduled": True, "realtime": True}],
}, ensure_ascii=False), encoding="utf-8")

(prof / "matter-media").mkdir(parents=True, exist_ok=True)
(prof / "matter-media" / "pic1.png").write_bytes(b"\\x89PNG\\r\\n\\x1a\\nfake")
(prof / "matter-files").mkdir(parents=True, exist_ok=True)
(prof / "matter-files" / "spec.pdf").write_bytes(b"%PDF-1.4 fake")

# 4. orchestration.db (bot_groups preserved, live runs/dispatches cleared)
orch = orca / "orchestration.db"
oc = sqlite3.connect(str(orch))
oc.execute("CREATE TABLE bot_groups (id TEXT PRIMARY KEY, record TEXT NOT NULL)")
oc.execute("CREATE TABLE bot_group_sidebar (group_id TEXT PRIMARY KEY, sidebar_order INTEGER, latest INTEGER)")
oc.execute("CREATE TABLE runs (id TEXT PRIMARY KEY)")
oc.execute("CREATE TABLE dispatch_contexts (id TEXT PRIMARY KEY)")
oc.execute("CREATE TABLE worker_dispatches (dispatch_id TEXT PRIMARY KEY)")
oc.execute("INSERT INTO bot_groups VALUES ('g1', ?)", (json.dumps({"id": "g1", "name": "Orca研发群", "folder": "group-orca"}, ensure_ascii=False),))
oc.execute("INSERT INTO bot_groups VALUES ('g2', ?)", (json.dumps({"id": "g2", "name": "EvoBase研发群", "folder": "group-evobase"}, ensure_ascii=False),))
oc.execute("INSERT INTO bot_group_sidebar VALUES ('g1', 0, NULL)")
oc.execute("INSERT INTO bot_group_sidebar VALUES ('g2', 1, NULL)")
oc.execute("INSERT INTO runs VALUES ('live-prod-run-1')")
oc.execute("INSERT INTO dispatch_contexts VALUES ('live-prod-dispatch-1')")
oc.execute("INSERT INTO worker_dispatches VALUES ('live-prod-worker-1')")
oc.commit()
oc.close()

# 5. bot-items.sqlite with WITHOUT ROWID table and prod path inside item_events
bi = orca / "bot-items.sqlite"
bc = sqlite3.connect(str(bi))
bc.execute("CREATE TABLE item_events (seq INTEGER PRIMARY KEY, payload TEXT)")
bc.execute("CREATE TABLE item_links (item_id TEXT, kind TEXT, ref TEXT, PRIMARY KEY (item_id, kind, ref)) WITHOUT ROWID")
bc.execute("INSERT INTO item_events VALUES (1, ?)", (json.dumps({"path": str(orca / "bots" / "bot-8")}),))
bc.execute("INSERT INTO item_links VALUES ('i1', 'file', ?)", (str(orca / "bots" / "bot-8" / "AGENTS.md"),))
bc.commit()
bc.close()

# 6. bots/ directory with internal symlink pointing to source_orca
skill_dir = orca / "bots" / "bot-8" / "skills" / "s1"
skill_dir.mkdir(parents=True, exist_ok=True)
(skill_dir / "SKILL.md").write_text("# skill", encoding="utf-8")
link_parent = orca / "bots" / "bot-8" / ".claude" / "skills"
link_parent.mkdir(parents=True, exist_ok=True)
os.symlink(str(skill_dir), str(link_parent / "s1"))

# 7. Runtime locks, caches, and bot-look-around.json in source (must never be copied)
(orca / "bot-look-around.json").write_text('{"bots":{"b1":{"armedAt":1}}}', encoding="utf-8")
os.symlink("host-12345", str(orca / "SingletonLock"))
(orca / "DevToolsActivePort").write_text("9222\\n/devtools/browser/x", encoding="utf-8")
(orca / "orca-runtime.json").write_text('{"pid": 12345}', encoding="utf-8")
(orca / "Cache").mkdir()
(orca / "Cache" / "entry").write_text("cached", encoding="utf-8")
(orca / ".profile-state-access").mkdir()
(orca / "daemon").mkdir()
(orca / "logs").mkdir()
(source_root / "client.lock").write_text("", encoding="utf-8")
`
    execFileSync('python3', ['-c', fixtureScript], { encoding: 'utf8' })

    // Pre-populate target with an existing blank dev-state + stale dead SingletonLock + stale WAL/cache
    const targetOrca = join(targetRoot, 'orca')
    const targetProf = join(targetOrca, 'profiles', 'local-default')
    mkdirSync(targetProf, { recursive: true })
    mkdirSync(join(targetOrca, 'Cache'), { recursive: true })
    symlinkSync('stale-host-999999', join(targetOrca, 'SingletonLock'))
    writeFileSync(join(targetOrca, 'bot-look-around.json'), '{"bots":{"stale":true}}')
    writeFileSync(join(targetProf, 'profile-state.db-wal'), 'stale-wal-garbage')
    writeFileSync(join(targetRoot, 'client.lock'), '')

    // Capture full stat snapshot of source before seeding
    const snapshotStats = (dir) =>
      execFileSync(
        'python3',
        [
          '-c',
          `import json, os; from pathlib import Path
root = Path(${JSON.stringify(dir)})
items = {}
for p in sorted(root.rglob("*")):
    st = os.lstat(p)
    items[str(p.relative_to(root))] = [st.st_mode, st.st_size, st.st_mtime_ns]
print(json.dumps(items, sort_keys=True))`
        ],
        { encoding: 'utf8' }
      )
    const beforeSourceStats = snapshotStats(sourceRoot)

    // Run seed_dev_state.py via CODEX_WORKBENCH_DEV_SEED_SOURCE
    const out = execFileSync(
      'python3',
      [resolve(root, 'scripts/seed_dev_state.py'), '--target', targetRoot, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, CODEX_WORKBENCH_DEV_SEED_SOURCE: sourceRoot }
      }
    )
    const res = JSON.parse(out)
    assert.equal(res.status, 'seeded')
    assert.equal(res.counts.projects, 2, 'must include WAL-uncheckpointed 2nd project')
    assert.equal(res.counts.groups, 2)
    assert.equal(res.counts.bots, 2)
    assert.equal(res.counts.matters, 1)
    assert.equal(res.counts.messages, 1)
    assert.ok(res.remappedPaths >= 4)
    assert.equal(res.remappedSymlinks, 1)

    // Verify source directory is 100% untouched
    assert.equal(snapshotStats(sourceRoot), beforeSourceStats)

    // Verify target locks/caches/look-around/cloud session are stripped
    for (const forbidden of [
      join(targetRoot, 'client.lock'),
      join(targetOrca, 'SingletonLock'),
      join(targetOrca, 'DevToolsActivePort'),
      join(targetOrca, 'orca-runtime.json'),
      join(targetOrca, 'Cache'),
      join(targetOrca, '.profile-state-access'),
      join(targetOrca, 'daemon'),
      join(targetOrca, 'logs'),
      join(targetOrca, 'bot-look-around.json'),
      join(targetProf, 'account-session.json.enc'),
      join(targetProf, 'profile-state.db-wal')
    ]) {
      assert.equal(existsSync(forbidden), false, `should not exist in target: ${forbidden}`)
    }

    // Verify media, files, and symlink remapping
    const realTargetOrca = realpathSync(targetOrca)
    assert.equal(existsSync(join(targetProf, 'matter-media', 'pic1.png')), true)
    assert.equal(existsSync(join(targetProf, 'matter-files', 'spec.pdf')), true)
    const remappedLink = readlinkSync(join(targetOrca, 'bots', 'bot-8', '.claude', 'skills', 's1'))
    assert.ok(remappedLink.startsWith(realTargetOrca), `symlink should point into target: ${remappedLink}`)
    assert.equal(remappedLink.includes(sourceRoot), false)

    // Verify profile index downgraded to local
    const idx = JSON.parse(readFileSync(join(targetOrca, 'orca-profile-index.json'), 'utf8'))
    assert.equal(idx.profiles[0].kind, 'local')
    assert.equal(idx.profiles[0].cloud, undefined)

    // Verify matter-collection-bootstrap.json disabled
    const bootstrap = JSON.parse(readFileSync(join(targetProf, 'matter-collection-bootstrap.json'), 'utf8'))
    assert.equal(bootstrap.enabled, false)

    // Deep-verify SQLite contents in target
    const auditOut = execFileSync(
      'python3',
      [
        '-c',
        `import hashlib, json, sqlite3
from pathlib import Path
t = Path(${JSON.stringify(targetRoot)})
o = t / "orca"
p = o / "profiles" / "local-default"

with sqlite3.connect(str(p / "profile-state.db")) as c:
    doc_rows = c.execute("SELECT domain, payload, content_hash FROM profile_state_documents").fetchall()
    docs = {k: json.loads(v) for k, v, _ in doc_rows}
    doc_hashes_valid = all(hashlib.sha256(v.encode("utf-8")).hexdigest() == ch for _, v, ch in doc_rows)
    auto_runs = c.execute("SELECT COUNT(*) FROM profile_state_automation_runs").fetchone()[0]
    auto_meta = c.execute("SELECT presence, content_hash FROM profile_state_automation_runs_meta WHERE domain='automationRuns'").fetchone()
    ws_parts = c.execute("SELECT COUNT(*) FROM profile_state_document_parts WHERE domain='workspaceSession'").fetchone()[0]
    wt_part_row = c.execute("SELECT payload, content_hash FROM profile_state_document_parts WHERE domain='worktreeMeta'").fetchone()
    wt_part = json.loads(wt_part_row[0])
    wt_part_hash_valid = hashlib.sha256(wt_part_row[0].encode("utf-8")).hexdigest() == wt_part_row[1]

with sqlite3.connect(str(p / "matter-collection.sqlite")) as c:
    mcfg = json.loads(c.execute("SELECT payload FROM collection_config").fetchone()[0])
    mretries = c.execute("SELECT COUNT(*) FROM collection_message_retries").fetchone()[0]
    mmatters = c.execute("SELECT COUNT(*) FROM collection_matters").fetchone()[0]

with sqlite3.connect(str(o / "orchestration.db")) as c:
    groups = c.execute("SELECT COUNT(*) FROM bot_groups").fetchone()[0]
    runs = c.execute("SELECT COUNT(*) FROM runs").fetchone()[0]
    dispatches = c.execute("SELECT COUNT(*) FROM dispatch_contexts").fetchone()[0]
    workers = c.execute("SELECT COUNT(*) FROM worker_dispatches").fetchone()[0]

with sqlite3.connect(str(o / "bot-items.sqlite")) as c:
    ev = json.loads(c.execute("SELECT payload FROM item_events").fetchone()[0])
    lnk = c.execute("SELECT ref FROM item_links").fetchone()[0]

print(json.dumps({
    "projects": len(docs["projects"]),
    "docHashesValid": doc_hashes_valid,
    "wtPartHashValid": wt_part_hash_valid,
    "autoMeta": list(auto_meta) if auto_meta else None,
    "automations": docs["automations"],
    "autoRuns": auto_runs,
    "hasWorkspaceSession": "workspaceSession" in docs,
    "wsParts": ws_parts,
    "wtDir": wt_part["dir"],
    "groupParent": docs["projectGroups"][0]["parentPath"],
    "fwPath": docs["folderWorkspaces"][0]["folderPath"],
    "botsLookAround": [b["lookAround"]["on"] for b in docs["bots"]],
    "botsTidyUp": [b["tidyUp"]["on"] for b in docs["bots"]],
    "hasAiVaultSearch": "aiVaultSearch" in docs["settings"],
    "mailboxEnabled": mcfg["enabled"],
    "mailboxRetries": mretries,
    "mailboxMatters": mmatters,
    "groups": groups,
    "runs": runs,
    "dispatches": dispatches,
    "workers": workers,
    "itemEventPath": ev["path"],
    "itemLinkRef": lnk,
}))`
      ],
      { encoding: 'utf8' }
    )
    const audit = JSON.parse(auditOut)
    assert.equal(audit.projects, 2)
    assert.equal(audit.docHashesValid, true)
    assert.equal(audit.wtPartHashValid, true)
    assert.deepEqual(audit.autoMeta, ['document', ''])
    assert.deepEqual(audit.automations, [])
    assert.equal(audit.autoRuns, 0)
    assert.equal(audit.hasWorkspaceSession, false)
    assert.equal(audit.wsParts, 0)
    assert.ok(audit.wtDir.startsWith(realTargetOrca))
    assert.ok(audit.groupParent.startsWith(realTargetOrca))
    assert.ok(audit.fwPath.startsWith(realTargetOrca))
    assert.deepEqual(audit.botsLookAround, [false, false])
    assert.deepEqual(audit.botsTidyUp, [false, false])
    assert.equal(audit.hasAiVaultSearch, false)
    assert.equal(audit.mailboxEnabled, false)
    assert.equal(audit.mailboxRetries, 0)
    assert.equal(audit.mailboxMatters, 1)
    assert.equal(audit.groups, 2)
    assert.equal(audit.runs, 0)
    assert.equal(audit.dispatches, 0)
    assert.equal(audit.workers, 0)
    assert.ok(audit.itemEventPath.startsWith(realTargetOrca))
    assert.ok(audit.itemLinkRef.startsWith(realTargetOrca))

    // Test active lock protection: live SingletonLock skips without modifying target
    const sentinel = join(targetOrca, 'sentinel.txt')
    writeFileSync(sentinel, 'keep-me')
    symlinkSync(`live-host-${process.pid}`, join(targetOrca, 'SingletonLock'))
    const lockedOut = execFileSync(
      'python3',
      [resolve(root, 'scripts/seed_dev_state.py'), '--target', targetRoot, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, CODEX_WORKBENCH_DEV_SEED_SOURCE: sourceRoot }
      }
    )
    const lockedRes = JSON.parse(lockedOut)
    assert.equal(lockedRes.status, 'skipped_locked')
    assert.equal(lockedRes.pid, process.pid)
    assert.equal(readFileSync(sentinel, 'utf8'), 'keep-me')
    unlinkSync(join(targetOrca, 'SingletonLock'))

    // Test active lock via orcad.lock
    writeFileSync(join(targetOrca, 'orcad.lock'), JSON.stringify({ pid: process.pid }))
    const orcadLockedOut = execFileSync(
      'python3',
      [resolve(root, 'scripts/seed_dev_state.py'), '--target', targetRoot, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, CODEX_WORKBENCH_DEV_SEED_SOURCE: sourceRoot }
      }
    )
    const orcadLockedRes = JSON.parse(orcadLockedOut)
    assert.equal(orcadLockedRes.status, 'skipped_locked')
    assert.equal(orcadLockedRes.lockSource, 'orcad.lock')

    // Test CODEX_WORKBENCH_DEV_SEED=0 skips completely
    const disabledTarget = join(sandbox, 'dev-state-disabled')
    const disabledOut = execFileSync(
      'python3',
      [resolve(root, 'scripts/seed_dev_state.py'), '--target', disabledTarget, '--json'],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          CODEX_WORKBENCH_DEV_SEED: '0',
          CODEX_WORKBENCH_DEV_SEED_SOURCE: sourceRoot
        }
      }
    )
    const disabledRes = JSON.parse(disabledOut)
    assert.equal(disabledRes.status, 'skipped_disabled')
    assert.equal(existsSync(disabledTarget), false)

    // Test strictly read-only source directory (chmod 0o555) with unindexed WAL still backs up cleanly
    const roSource = join(sandbox, 'ro-source')
    const roProf = join(roSource, 'orca', 'profiles', 'local-default')
    mkdirSync(roProf, { recursive: true })
    copyFileSync(join(sourceRoot, 'orca', 'orca-profile-index.json'), join(roSource, 'orca', 'orca-profile-index.json'))
    copyFileSync(join(sourceRoot, 'orca', 'profiles', 'local-default', 'profile-state.db'), join(roProf, 'profile-state.db'))
    copyFileSync(join(sourceRoot, 'orca', 'profiles', 'local-default', 'profile-state.db-wal'), join(roProf, 'profile-state.db-wal'))
    chmodSync(roProf, 0o555)
    try {
      const roTarget = join(sandbox, 'dev-state-from-ro')
      const roOut = execFileSync(
        'python3',
        [resolve(root, 'scripts/seed_dev_state.py'), '--source', roSource, '--target', roTarget, '--json'],
        { encoding: 'utf8' }
      )
      const roRes = JSON.parse(roOut)
      assert.equal(roRes.status, 'seeded')
      assert.equal(roRes.counts.projects, 2)
      assert.equal(lstatSync(roProf).mode & 0o777, 0o555)
    } finally {
      chmodSync(roProf, 0o755)
    }
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('seed_dev_state.py performs online read-only SQLite WAL backup while live writer holds DB open', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'codex-dev-seed-live-wal-'))
  try {
    const out = execFileSync(
      'python3',
      [
        '-c',
        `import json, os, sqlite3, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(resolve(root, 'scripts'))})
import seed_dev_state as sds

sandbox = Path(${JSON.stringify(sandbox)})
src = sandbox / "live-prod"
orca = src / "orca"
prof = orca / "profiles" / "local-default"
prof.mkdir(parents=True)
(orca / "orca-profile-index.json").write_text(json.dumps({
    "schemaVersion": 1,
    "activeProfileId": "local-default",
    "profiles": [{"id": "local-default", "name": "Personal", "avatar": {"kind": "initials", "initials": "P", "color": "neutral"}, "kind": "local", "createdAt": 1, "updatedAt": 1, "lastOpenedAt": 1}]
}), encoding="utf-8")
os.symlink(f"live-host-{os.getpid()}", str(orca / "SingletonLock"))

pstate = prof / "profile-state.db"
writer = sqlite3.connect(str(pstate))
writer.execute("PRAGMA journal_mode=WAL")
writer.execute("PRAGMA wal_autocheckpoint=0")
writer.execute("CREATE TABLE profile_state_documents (domain TEXT PRIMARY KEY, payload TEXT NOT NULL)")
writer.execute("INSERT INTO profile_state_documents VALUES ('projects', ?)", (json.dumps([{"id": "p-live", "displayName": "LiveWalProject"}]),))
writer.commit()

before = {p.name: (p.stat().st_size, p.stat().st_mtime_ns) for p in prof.iterdir()}
target = sandbox / "dev-target"
res = sds.seed_dev_state(src, target)
after = {p.name: (p.stat().st_size, p.stat().st_mtime_ns) for p in prof.iterdir()}

writer.close()

with sqlite3.connect(str(target / "orca" / "profiles" / "local-default" / "profile-state.db")) as check:
    projects = json.loads(check.execute("SELECT payload FROM profile_state_documents WHERE domain='projects'").fetchone()[0])

print(json.dumps({"status": res["status"], "projects": projects, "sourceUnchanged": before == after}))`
      ],
      { encoding: 'utf8' }
    )
    const parsed = JSON.parse(out)
    assert.equal(parsed.status, 'seeded')
    assert.equal(parsed.projects.length, 1)
    assert.equal(parsed.projects[0].displayName, 'LiveWalProject')
    assert.equal(parsed.sourceUnchanged, true)
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('workbench.mjs falls back to isolated dev-state when CODEX_WORKBENCH_DATA_DIR inherits prod or seed-source path', () => {
  const sandbox = mkdtempSync(join(tmpdir(), 'codex-workbench-env-test-'))
  try {
    const fakeHome = join(sandbox, 'home')
    const fakeRepo = join(sandbox, 'repo')
    const prodDir = defaultProdDataDir({}, 'darwin', fakeHome)
    const prodOrca = join(prodDir, 'orca')
    mkdirSync(join(prodOrca, 'profiles', 'local-default'), { recursive: true })
    mkdirSync(fakeRepo, { recursive: true })

    // Create a symlink pointing at the prod directory to test symlink overlap detection
    const prodSymlink = join(sandbox, 'prod-link')
    symlinkSync(prodDir, prodSymlink)

    const expectedFallback = resolve(fakeRepo, 'build', 'dev-state')

    // 1. Exact prod path, trailing slashes, tilde path, subdir, non-existent nested subdir, and symlink all fall back safely
    for (const inherited of [
      prodDir,
      `${prodDir}/`,
      `${prodDir}///`,
      '~/Library/Application Support/CodexExpressionClient',
      prodOrca,
      join(prodOrca, 'nested', 'leaf'),
      prodSymlink,
      join(prodSymlink, 'orca')
    ]) {
      const res = resolveDevDataDir({
        repoRoot: fakeRepo,
        env: { CODEX_WORKBENCH_DATA_DIR: inherited },
        platform: 'darwin',
        home: fakeHome
      })
      assert.equal(res.devDataDir, expectedFallback, `should fall back for ${inherited}`)
      assert.equal(res.reason, 'prod-overlap')
      assert.ok(res.notice && res.notice.includes('已自动隔离切换到'))
    }

    // 2. Overlapping custom CODEX_WORKBENCH_DEV_SEED_SOURCE (direct, trailing slash, subdir, symlink) also falls back safely
    const customSource = join(sandbox, 'custom-prod-source')
    mkdirSync(join(customSource, 'orca', 'profiles', 'local-default'), { recursive: true })
    const customSourceLink = join(sandbox, 'custom-source-link')
    symlinkSync(customSource, customSourceLink)

    for (const target of [customSource, `${customSource}/`, join(customSource, 'orca'), customSourceLink]) {
      const res = resolveDevDataDir({
        repoRoot: fakeRepo,
        env: {
          CODEX_WORKBENCH_DATA_DIR: target,
          CODEX_WORKBENCH_DEV_SEED_SOURCE: customSource
        },
        platform: 'darwin',
        home: fakeHome
      })
      assert.equal(res.devDataDir, expectedFallback, `should fall back for seed-source overlap: ${target}`)
      assert.equal(res.reason, 'seed-source-overlap')
      assert.ok(res.notice && res.notice.includes('快照源目录重叠'))
    }

    // 3. Explicit independent isolated directory is preserved verbatim
    const explicitIsolated = join(sandbox, 'explicit-isolated-dev')
    const explicitRes = resolveDevDataDir({
      repoRoot: fakeRepo,
      env: {
        CODEX_WORKBENCH_DATA_DIR: explicitIsolated,
        CODEX_WORKBENCH_DEV_SEED_SOURCE: customSource
      },
      platform: 'darwin',
      home: fakeHome
    })
    assert.equal(explicitRes.devDataDir, resolve(explicitIsolated))
    assert.equal(explicitRes.fellBackFrom, null)
    assert.equal(explicitRes.notice, null)

    // 4. Sanitized child env drops all inherited packaged-workbench variables while keeping dev flags
    const sanitized = buildSanitizedChildEnv(
      {
        PATH: '/usr/bin',
        CODEX_WORKBENCH_DATA_DIR: prodDir,
        ORCA_USER_DATA_PATH: prodOrca,
        ORCA_DEV_USER_DATA_PATH: prodOrca,
        ORCA_DATA_DIR: prodDir,
        ORCA_TERMINAL_HANDLE: 'structworker_123',
        ORCA_AGENT_SESSION_ID: 'sess-1',
        ORCA_CLI_COMMAND: '/Applications/CodexWorkbench.app/Contents/Resources/bin/orca',
        ELECTRON_RUN_AS_NODE: '1',
        ELECTRON_FORCE_IS_PACKAGED: '1',
        ORCA_BACKGROUND_LAUNCH: '1',
        CODEX_WORKBENCH_DEV_SEED: '1',
        CODEX_WORKBENCH_DEV_SEED_SOURCE: customSource
      },
      { development: true, checking: false }
    )
    for (const dropped of [
      'CODEX_WORKBENCH_DATA_DIR',
      'ORCA_USER_DATA_PATH',
      'ORCA_DEV_USER_DATA_PATH',
      'ORCA_DATA_DIR',
      'ORCA_TERMINAL_HANDLE',
      'ORCA_AGENT_SESSION_ID',
      'ORCA_CLI_COMMAND',
      'ELECTRON_RUN_AS_NODE',
      'ELECTRON_FORCE_IS_PACKAGED'
    ]) {
      assert.equal(sanitized[dropped], undefined, `should drop inherited ${dropped}`)
    }
    assert.equal(sanitized.ORCA_BACKGROUND_LAUNCH, '1')
    assert.equal(sanitized.CODEX_WORKBENCH_DEV_SEED, '1')
    assert.equal(sanitized.CODEX_WORKBENCH_DEV_SEED_SOURCE, customSource)

    // 5. End-to-end fallback resolution + seed_dev_state.py succeeds with zero writes to source
    writeFileSync(
      join(customSource, 'orca', 'orca-profile-index.json'),
      JSON.stringify({
        schemaVersion: 1,
        activeProfileId: 'local-default',
        profiles: [
          {
            id: 'local-default',
            name: 'Personal',
            avatar: { kind: 'initials', initials: 'P', color: 'neutral' },
            kind: 'local',
            createdAt: 1,
            updatedAt: 1,
            lastOpenedAt: 1
          }
        ]
      })
    )
    const beforeSourceStat = execFileSync(
      'python3',
      [
        '-c',
        `import json, os; from pathlib import Path
root = Path(${JSON.stringify(customSource)})
print(json.dumps({str(p.relative_to(root)): [os.lstat(p).st_size, os.lstat(p).st_mtime_ns] for p in sorted(root.rglob('*'))}, sort_keys=True))`
      ],
      { encoding: 'utf8' }
    )
    const fallbackRes = resolveDevDataDir({
      repoRoot: fakeRepo,
      env: {
        CODEX_WORKBENCH_DATA_DIR: customSourceLink,
        CODEX_WORKBENCH_DEV_SEED_SOURCE: customSource
      },
      platform: 'darwin',
      home: fakeHome
    })
    assert.equal(fallbackRes.devDataDir, expectedFallback)
    const seedOut = execFileSync(
      'python3',
      [resolve(root, 'scripts/seed_dev_state.py'), '--target', fallbackRes.devDataDir, '--json'],
      {
        encoding: 'utf8',
        env: { ...process.env, CODEX_WORKBENCH_DEV_SEED_SOURCE: customSource }
      }
    )
    const seedParsed = JSON.parse(seedOut)
    assert.equal(seedParsed.status, 'seeded')
    assert.equal(existsSync(join(expectedFallback, 'orca', 'codex-dev-seed.json')), true)
    const afterSourceStat = execFileSync(
      'python3',
      [
        '-c',
        `import json, os; from pathlib import Path
root = Path(${JSON.stringify(customSource)})
print(json.dumps({str(p.relative_to(root)): [os.lstat(p).st_size, os.lstat(p).st_mtime_ns] for p in sorted(root.rglob('*'))}, sort_keys=True))`
      ],
      { encoding: 'utf8' }
    )
    assert.equal(afterSourceStat, beforeSourceStat)
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('fast_update.py find_adhoc_nested_apps distinguishes ad-hoc and certificate-signed nested helpers', () => {
  if (process.platform !== 'darwin') return
  const sandbox = mkdtempSync(join(tmpdir(), 'codex-adhoc-detect-test-'))
  try {
    const out = execFileSync(
      'python3',
      [
        '-c',
        `import json, plistlib, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(resolve(root, 'scripts'))})
import fast_update as fu

sandbox = Path(${JSON.stringify(sandbox)})
app = sandbox / 'FakeWorkbench.app'

def make_bundle(bundle_dir: Path, exe_name: str, bundle_id: str):
    (bundle_dir / 'Contents' / 'MacOS').mkdir(parents=True, exist_ok=True)
    exe = bundle_dir / 'Contents' / 'MacOS' / exe_name
    shutil.copyfile('/usr/bin/true', exe)
    exe.chmod(0o755)
    with (bundle_dir / 'Contents' / 'Info.plist').open('wb') as f:
        plistlib.dump({
            'CFBundleIdentifier': bundle_id,
            'CFBundleExecutable': exe_name,
            'CFBundlePackageType': 'APPL',
        }, f)

make_bundle(app, 'FakeWorkbench', fu.APP_ID)
helper_main = app / 'Contents/Frameworks/CodexWorkbench Helper.app'
helper_renderer = app / 'Contents/Frameworks/CodexWorkbench Helper (Renderer).app'
orca_agents = app / 'Contents/Helpers/Orca Agents.app'
make_bundle(helper_main, 'CodexWorkbench Helper', 'local.codex.expression-client.helper')
make_bundle(helper_renderer, 'CodexWorkbench Helper (Renderer)', 'local.codex.expression-client.helper.renderer')
make_bundle(orca_agents, 'Orca Agents', 'local.codex.expression-client.agents')
(app / 'Contents/Frameworks/Ignored.framework').mkdir(parents=True, exist_ok=True)
(app / 'Contents/Helpers/README.txt').write_text('ignore me', encoding='utf-8')

# 1. Real codesign check: ad-hoc signed nested apps are detected; system-signed binary is non-adhoc.
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(helper_main)], check=True, capture_output=True)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(orca_agents)], check=True, capture_output=True)
real_adhoc = fu.find_adhoc_nested_apps(app)
real_system_bin_adhoc = fu.is_adhoc_signed(Path('/usr/bin/true'))
real_adhoc_helper_flag = fu.is_adhoc_signed(helper_main)

# 2. Stubbed codesign output covering Signature=adhoc, Authority=cert, and cdhash-only fallback.
calls = []
def fake_run(cmd, capture_output=False, text=False, **kwargs):
    calls.append(list(cmd))
    target = Path(cmd[-1]).name
    if '-dvvv' in cmd:
        if target == 'CodexWorkbench Helper.app':
            return subprocess.CompletedProcess(cmd, 0, '', 'Signature=adhoc\\nCDHash=aaaa\\n')
        if target == 'CodexWorkbench Helper (Renderer).app':
            return subprocess.CompletedProcess(cmd, 0, '', 'Signature size=1828\\nAuthority=CodexWorkbench Local Signing\\n')
        if target == 'Orca Agents.app':
            return subprocess.CompletedProcess(cmd, 0, '', 'CDHash=bbbb\\nTeamIdentifier=not set\\n')
    if '-dr' in cmd:
        if target == 'Orca Agents.app':
            return subprocess.CompletedProcess(cmd, 0, '# designated => cdhash H"bbbb"\\n', '')
        return subprocess.CompletedProcess(cmd, 0, 'designated => identifier "x" and certificate root = H"1234"\\n', '')
    raise AssertionError(f'Unexpected command: {cmd}')

fu.subprocess.run = fake_run
stubbed_adhoc = fu.find_adhoc_nested_apps(app)
dr_targets = [Path(c[-1]).name for c in calls if '-dr' in c]

print(json.dumps({
    'realAdhoc': real_adhoc,
    'realSystemBinAdhoc': real_system_bin_adhoc,
    'realAdhocHelperFlag': real_adhoc_helper_flag,
    'stubbedAdhoc': stubbed_adhoc,
    'drTargets': dr_targets,
}))`
      ],
      { encoding: 'utf8' }
    )
    const res = JSON.parse(out)
    assert.deepEqual(res.realAdhoc, [
      'Contents/Frameworks/CodexWorkbench Helper.app',
      'Contents/Helpers/Orca Agents.app'
    ])
    assert.equal(res.realSystemBinAdhoc, false)
    assert.equal(res.realAdhocHelperFlag, true)
    assert.deepEqual(res.stubbedAdhoc, [
      'Contents/Frameworks/CodexWorkbench Helper.app',
      'Contents/Helpers/Orca Agents.app'
    ])
    // Renderer already has Authority=..., so -dr should only be invoked for Orca Agents fallback.
    assert.deepEqual(res.drTargets, ['Orca Agents.app'])
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})

test('fast_update.py sign_bundle signs ad-hoc helpers individually without --deep and keeps outer-only when already signed', () => {
  if (process.platform !== 'darwin') return
  const out = execFileSync(
    'python3',
    [
      '-c',
      `import json, subprocess, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(resolve(root, 'scripts'))})
import fast_update as fu

staged = Path('/tmp/fake-staged-CodexWorkbench.app')

def run_case(identity, adhoc_list, first_verify_rc=0):
    commands = []
    verify_calls = 0
    fu.find_adhoc_nested_apps = lambda _path: list(adhoc_list)
    def fake_run(cmd, capture_output=False, text=False, **kwargs):
        nonlocal verify_calls
        commands.append(list(cmd))
        if '--verify' in cmd:
            verify_calls += 1
            if first_verify_rc != 0 and verify_calls == 1:
                return subprocess.CompletedProcess(cmd, first_verify_rc, '', 'a sealed resource is missing or invalid')
        return subprocess.CompletedProcess(cmd, 0, '', '')
    fu.subprocess.run = fake_run
    info = fu.sign_bundle(staged, identity)
    report = fu.format_signing_report({'identity': identity, 'name': 'Test Cert', 'isAdhoc': identity == '-'}, info)
    return {'info': info, 'report': report, 'commands': commands}

case_upgrade = run_case(
    'CERT_HASH_123',
    ['Contents/Frameworks/CodexWorkbench Helper.app', 'Contents/Helpers/Orca Agents.app'],
)
case_upgrade_fallback = run_case(
    'CERT_HASH_123',
    ['Contents/Frameworks/CodexWorkbench Helper.app'],
    first_verify_rc=1,
)
case_outer = run_case('CERT_HASH_123', [])
case_adhoc_target = run_case('-', ['Contents/Frameworks/CodexWorkbench Helper.app'])
case_fallback = run_case('CERT_HASH_123', [], first_verify_rc=1)

print(json.dumps({
    'upgrade': case_upgrade,
    'upgradeFallback': case_upgrade_fallback,
    'outer': case_outer,
    'adhocTarget': case_adhoc_target,
    'fallback': case_fallback,
}))`
    ],
    { encoding: 'utf8' }
  )
  const res = JSON.parse(out)

  // 1. Ad-hoc helpers present with cert identity -> sign ONLY each ad-hoc helper + outer bundle (NO --deep!) + verify
  assert.equal(res.upgrade.info.mode, 'targeted-helpers')
  assert.equal(res.upgrade.info.reason, 'upgrade-adhoc-helpers')
  assert.deepEqual(res.upgrade.info.upgradedHelpers, [
    'Contents/Frameworks/CodexWorkbench Helper.app',
    'Contents/Helpers/Orca Agents.app'
  ])
  assert.equal(res.upgrade.commands.length, 4)
  assert.equal(res.upgrade.commands[0].includes('--deep'), false)
  assert.equal(res.upgrade.commands[0].at(-1), '/tmp/fake-staged-CodexWorkbench.app/Contents/Frameworks/CodexWorkbench Helper.app')
  assert.equal(res.upgrade.commands[1].includes('--deep'), false)
  assert.equal(res.upgrade.commands[1].at(-1), '/tmp/fake-staged-CodexWorkbench.app/Contents/Helpers/Orca Agents.app')
  assert.equal(res.upgrade.commands[2].includes('--deep'), false)
  assert.equal(res.upgrade.commands[2].at(-1), '/tmp/fake-staged-CodexWorkbench.app')
  assert.equal(res.upgrade.commands[3].includes('--verify'), true)
  assert.equal(res.upgrade.report.mode, 'targeted-helpers')
  assert.equal(res.upgrade.report.reason, 'upgrade-adhoc-helpers')
  assert.deepEqual(res.upgrade.report.upgradedHelpers, res.upgrade.info.upgradedHelpers)

  // 2. Targeted helper upgrade verify fails -> falls back to --deep
  assert.equal(res.upgradeFallback.info.mode, 'deep')
  assert.equal(res.upgradeFallback.info.reason, 'targeted-helpers-verify-fallback')
  assert.equal(res.upgradeFallback.commands.at(-2).includes('--deep'), true)
  assert.equal(res.upgradeFallback.commands.at(-1).includes('--verify'), true)

  // 3. All nested helpers already cert-signed -> stay fast outer-only
  assert.equal(res.outer.info.mode, 'outer-only')
  assert.equal(res.outer.info.reason, undefined)
  assert.equal(res.outer.info.upgradedHelpers, undefined)
  assert.equal(res.outer.commands.length, 2)
  assert.equal(res.outer.commands[0].includes('--deep'), false)
  assert.equal(res.outer.commands[1].includes('--verify'), true)
  assert.equal(res.outer.report.mode, 'outer-only')
  assert.equal(res.outer.report.upgradedHelpers, undefined)

  // 4. Ad-hoc target identity ('-') -> stay outer-only without pointless helper upgrade
  assert.equal(res.adhocTarget.info.mode, 'outer-only')
  assert.equal(res.adhocTarget.commands.length, 2)
  assert.equal(res.adhocTarget.commands[0].includes('--deep'), false)

  // 5. No ad-hoc helpers, but outer-only verification fails -> fall back to --deep
  assert.equal(res.fallback.info.mode, 'deep')
  assert.equal(res.fallback.info.reason, 'outer-verify-fallback')
  assert.equal(res.fallback.info.upgradedHelpers, undefined)
  assert.equal(res.fallback.commands.length, 4)
  assert.equal(res.fallback.commands[0].includes('--deep'), false)
  assert.equal(res.fallback.commands[2].includes('--deep'), true)
  assert.equal(res.fallback.commands[3].includes('--verify'), true)
})

test('fast_update.py real codesign roundtrip upgrades ad-hoc helpers without touching Electron Framework then stays outer-only', () => {
  if (process.platform !== 'darwin') return
  const signing = resolveMacSigningIdentity()
  if (!signing || signing.isAdhoc || !signing.identity || signing.identity === '-') return

  const sandbox = mkdtempSync(join(tmpdir(), 'codex-real-targeted-sign-test-'))
  try {
    const out = execFileSync(
      'python3',
      [
        '-c',
        `import hashlib, json, plistlib, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(resolve(root, 'scripts'))})
import fast_update as fu

sandbox = Path(${JSON.stringify(sandbox)})
identity = ${JSON.stringify(signing.identity)}
app = sandbox / 'CodexWorkbench.app'

def make_bundle(bundle_dir: Path, exe_name: str, bundle_id: str):
    (bundle_dir / 'Contents' / 'MacOS').mkdir(parents=True, exist_ok=True)
    exe = bundle_dir / 'Contents' / 'MacOS' / exe_name
    shutil.copyfile('/usr/bin/true', exe)
    exe.chmod(0o755)
    with (bundle_dir / 'Contents' / 'Info.plist').open('wb') as f:
        plistlib.dump({
            'CFBundleIdentifier': bundle_id,
            'CFBundleExecutable': exe_name,
            'CFBundlePackageType': 'APPL',
        }, f)

make_bundle(app, 'CodexWorkbench', fu.APP_ID)
make_bundle(app / 'Contents/Frameworks/CodexWorkbench Helper.app', 'CodexWorkbench Helper', 'local.codex.expression-client.helper')
make_bundle(app / 'Contents/Helpers/Orca Agents.app', 'Orca Agents', 'local.codex.expression-client.agents')

# Add a valid simulated Electron Framework.framework bundle whose helper & binary must NOT be re-signed.
ef_root = app / 'Contents/Frameworks/Electron Framework.framework'
ef_ver = ef_root / 'Versions/A'
ef_helpers = ef_ver / 'Helpers'
ef_res = ef_ver / 'Resources'
ef_helpers.mkdir(parents=True, exist_ok=True)
ef_res.mkdir(parents=True, exist_ok=True)
ef_bin = ef_ver / 'Electron Framework'
shutil.copyfile('/usr/bin/true', ef_bin)
ef_bin.chmod(0o755)
with (ef_res / 'Info.plist').open('wb') as f:
    plistlib.dump({
        'CFBundleIdentifier': 'com.github.Electron.framework',
        'CFBundleExecutable': 'Electron Framework',
        'CFBundlePackageType': 'FMWK',
    }, f)
crashpad = ef_helpers / 'chrome_crashpad_handler'
shutil.copyfile('/usr/bin/true', crashpad)
crashpad.chmod(0o755)
(ef_root / 'Versions/Current').symlink_to('A')
(ef_root / 'Electron Framework').symlink_to('Versions/Current/Electron Framework')
(ef_root / 'Resources').symlink_to('Versions/Current/Resources')
(ef_root / 'Helpers').symlink_to('Versions/Current/Helpers')

# Sign entire temporary bundle ad-hoc first (simulating legacy ad-hoc helpers + stock Electron Framework).
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(crashpad)], check=True, capture_output=True)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(ef_root)], check=True, capture_output=True)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app / 'Contents/Frameworks/CodexWorkbench Helper.app')], check=True, capture_output=True)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app / 'Contents/Helpers/Orca Agents.app')], check=True, capture_output=True)
subprocess.run(['/usr/bin/codesign', '--force', '--sign', '-', str(app)], check=True, capture_output=True)

crashpad_sha_before = hashlib.sha256(crashpad.read_bytes()).hexdigest()
ef_bin_sha_before = hashlib.sha256(ef_bin.read_bytes()).hexdigest()

dry_before = json.loads(subprocess.check_output(
    ['python3', str(Path(${JSON.stringify(resolve(root, 'scripts/fast_update.py'))})), '--dry-run', '--json', '--target-app', str(app)],
    text=True,
))
first_sign = fu.sign_bundle(app, identity)
crashpad_sha_after = hashlib.sha256(crashpad.read_bytes()).hexdigest()
ef_bin_sha_after = hashlib.sha256(ef_bin.read_bytes()).hexdigest()
remaining_adhoc = fu.find_adhoc_nested_apps(app)
dry_after = json.loads(subprocess.check_output(
    ['python3', str(Path(${JSON.stringify(resolve(root, 'scripts/fast_update.py'))})), '--dry-run', '--json', '--target-app', str(app)],
    text=True,
))
second_sign = fu.sign_bundle(app, identity)

print(json.dumps({
    'dryBefore': dry_before['signing'],
    'firstSign': first_sign,
    'crashpadUnchanged': crashpad_sha_before == crashpad_sha_after,
    'efBinUnchanged': ef_bin_sha_before == ef_bin_sha_after,
    'remainingAdhoc': remaining_adhoc,
    'dryAfter': dry_after['signing'],
    'secondSign': second_sign,
}))`
      ],
      { encoding: 'utf8' }
    )
    const res = JSON.parse(out)
    assert.equal(res.dryBefore.plannedMode, 'targeted-helpers')
    assert.equal(res.dryBefore.willUpgradeAdhocHelpers, true)
    assert.deepEqual(res.dryBefore.adhocNestedHelpers, [
      'Contents/Frameworks/CodexWorkbench Helper.app',
      'Contents/Helpers/Orca Agents.app'
    ])

    assert.equal(res.firstSign.mode, 'targeted-helpers')
    assert.equal(res.firstSign.reason, 'upgrade-adhoc-helpers')
    assert.deepEqual(res.firstSign.upgradedHelpers, [
      'Contents/Frameworks/CodexWorkbench Helper.app',
      'Contents/Helpers/Orca Agents.app'
    ])
    assert.equal(res.crashpadUnchanged, true, 'Electron Framework chrome_crashpad_handler must remain untouched')
    assert.equal(res.efBinUnchanged, true, 'Electron Framework binary must remain untouched')
    assert.deepEqual(res.remainingAdhoc, [])

    assert.equal(res.dryAfter.plannedMode, 'outer-only')
    assert.equal(res.dryAfter.willUpgradeAdhocHelpers, false)
    assert.deepEqual(res.dryAfter.adhocNestedHelpers, [])

    assert.equal(res.secondSign.mode, 'outer-only')
    assert.equal(res.secondSign.upgradedHelpers, undefined)
  } finally {
    rmSync(sandbox, { recursive: true, force: true })
  }
})
