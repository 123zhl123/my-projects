#!/usr/bin/env python3
"""Incrementally update CodexWorkbench.app without full electron-builder/native rebuilds."""
from __future__ import annotations
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
ORCA_ROOT = ROOT / 'orca'
APP_ID = 'local.codex.expression-client'
DEFAULT_TARGET_APP = Path('/Applications/Orca.app') if Path('/Applications/Orca.app').exists() else (Path.home() / 'Applications/CodexWorkbench.app')
CLI_LINK = Path.home() / '.local/bin/orca'
DEV_CLI_SHIM = ROOT / 'scripts/orca-dev-cli.sh'
SOURCE_CLI_ENTRY = ORCA_ROOT / 'out/cli/index.js'
DEFAULT_CLI_OVERRIDE_FILE = Path.home() / 'Library/Application Support/CodexExpressionClient/dev-cli-override.path'
DEFAULT_REPORT_PATH = ROOT / 'build/fast-update-report.json'
DEFAULT_SWAP_LOG_PATH = ROOT / 'build/fast-update-swap.log'
LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
TRASH = Path.home() / '.Trash'
PROXY_ENV_WHITELIST = (
    'HTTP_PROXY',
    'HTTPS_PROXY',
    'ALL_PROXY',
    'NO_PROXY',
    'http_proxy',
    'https_proxy',
    'all_proxy',
    'no_proxy',
)
NESTED_APP_DIRS = (
    'Contents/Frameworks',
    'Contents/Helpers',
    'Contents/Resources',
)


def launcher_supports_cli_override(target_app: Path) -> bool:
    launcher = target_app / 'Contents/Resources/bin/orca'
    try:
        return 'dev-cli-override.path' in launcher.read_text(encoding='utf-8', errors='ignore')
    except OSError:
        return False


def read_cli_override(override_file: Path) -> str | None:
    try:
        line = override_file.read_text(encoding='utf-8').splitlines()[0].strip()
        return line or None
    except (OSError, IndexError):
        return None


def write_cli_override(override_file: Path, cli_entry: Path):
    override_file.parent.mkdir(parents=True, exist_ok=True)
    tmp = override_file.with_name(f'.dev-cli-override-{os.getpid()}.tmp')
    tmp.write_text(f'{cli_entry.resolve()}\n', encoding='utf-8')
    tmp.chmod(0o600)
    tmp.replace(override_file)


def remove_cli_override(override_file: Path) -> bool:
    if override_file.exists() or override_file.is_symlink():
        override_file.unlink()
        return True
    return False


def app_id(path: Path):
    try:
        with (path / 'Contents/Info.plist').open('rb') as stream:
            return plistlib.load(stream).get('CFBundleIdentifier')
    except (OSError, ValueError):
        return None


def resolve_signing_identity(explicit: str | None = None, keychain: Path | None = None):
    env = dict(os.environ)
    if explicit:
        env['CODEX_WORKBENCH_SIGN_IDENTITY'] = explicit
    script = (
        'const { resolveMacSigningIdentity } = require(process.argv[1]);'
        'const kc = process.argv[2] || undefined;'
        'console.log(JSON.stringify(resolveMacSigningIdentity({ keychainFile: kc })));'
    )
    out = subprocess.check_output(
        ['node', '-e', script, str(ROOT / 'scripts/signing.cjs'), str(keychain) if keychain else ''],
        env=env,
        text=True,
    )
    return json.loads(out.strip())


def run_workbench_node(pnpm_args, *, extra_env=None, quiet_stdout=False):
    env = dict(os.environ)
    if extra_env:
        env.update(extra_env)
    subprocess.run(
        ['node', str(ROOT / 'scripts/workbench.mjs'), *pnpm_args],
        cwd=str(ROOT),
        env=env,
        stdout=sys.stderr if quiet_stdout else None,
        check=True,
    )


def run_build_target(only: str, *, quiet_stdout=False):
    t0 = time.monotonic()
    out_stream = sys.stderr if quiet_stdout else None
    run_workbench_node(['run', 'build:packages'], quiet_stdout=quiet_stdout)
    if only == 'cli':
        run_workbench_node(['exec', 'node', 'config/scripts/cli-build/build-cli.mjs'], quiet_stdout=quiet_stdout)
        run_workbench_node(['exec', 'node', 'config/scripts/cli-build/verify-cli-bin.mjs', '--fix-executable', '--fix-package-json'], quiet_stdout=quiet_stdout)
    elif only == 'renderer':
        run_workbench_node(
            ['exec', 'node', 'config/scripts/desktop-build/execution/run-electron-vite-build.mjs', '--config', 'config/electron-vite-target.config.cts', '--ignoreConfigWarning'],
            extra_env={'ORCA_ELECTRON_VITE_TARGET': 'renderer'},
            quiet_stdout=quiet_stdout,
        )
        run_workbench_node(['run', 'build:web-from-renderer'], quiet_stdout=quiet_stdout)
    elif only == 'main':
        env_main = dict(os.environ, ORCA_ELECTRON_VITE_TARGET='main')
        env_preload = dict(os.environ, ORCA_ELECTRON_VITE_TARGET='preload')
        cmd = [
            'node', str(ROOT / 'scripts/workbench.mjs'),
            'exec', 'node', 'config/scripts/desktop-build/execution/run-electron-vite-build.mjs',
            '--config', 'config/electron-vite-target.config.cts', '--ignoreConfigWarning',
        ]
        p_main = subprocess.Popen(cmd, cwd=str(ROOT), env=env_main, stdout=out_stream)
        p_preload = subprocess.Popen(cmd, cwd=str(ROOT), env=env_preload, stdout=out_stream)
        rc_main = p_main.wait()
        rc_preload = p_preload.wait()
        if rc_main != 0 or rc_preload != 0:
            raise RuntimeError(f'增量编译失败：main={rc_main}, preload={rc_preload}')
    elif only == 'all':
        p_vite = subprocess.Popen(
            ['node', str(ROOT / 'scripts/workbench.mjs'), 'run', 'build:electron-vite:parallel'],
            cwd=str(ROOT),
            env=dict(os.environ),
            stdout=out_stream,
        )
        p_cli = subprocess.Popen(
            ['node', str(ROOT / 'scripts/workbench.mjs'), 'exec', 'node', 'config/scripts/cli-build/build-cli.mjs'],
            cwd=str(ROOT),
            env=dict(os.environ),
            stdout=out_stream,
        )
        rc_vite = p_vite.wait()
        rc_cli = p_cli.wait()
        if rc_vite != 0 or rc_cli != 0:
            raise RuntimeError(f'并行增量编译失败：electron-vite={rc_vite}, cli={rc_cli}')
        run_workbench_node(['exec', 'node', 'config/scripts/cli-build/verify-cli-bin.mjs', '--fix-executable', '--fix-package-json'], quiet_stdout=quiet_stdout)
        run_workbench_node(['run', 'build:web-from-renderer'], quiet_stdout=quiet_stdout)
    else:
        raise ValueError(f'Unsupported scope: {only}')
    return round(time.monotonic() - t0, 2)


def clone_bundle(source: Path, dest: Path):
    clone = subprocess.run(['/bin/cp', '-cR', str(source), str(dest)], capture_output=True)
    if clone.returncode != 0:
        if dest.exists():
            shutil.rmtree(dest)
        subprocess.run(['/usr/bin/ditto', str(source), str(dest)], check=True)


def list_nested_apps(app_path: Path) -> list[Path]:
    nested: list[Path] = []
    for rel_dir in NESTED_APP_DIRS:
        parent = app_path / rel_dir
        if not parent.is_dir():
            continue
        for candidate in sorted(parent.iterdir(), key=lambda p: p.name):
            if candidate.suffix == '.app' and candidate.is_dir():
                nested.append(candidate)
    return nested


def is_adhoc_signed(bundle_path: Path) -> bool:
    info = subprocess.run(
        ['/usr/bin/codesign', '-dvvv', str(bundle_path)],
        capture_output=True,
        text=True,
    )
    combined = (info.stderr or '') + '\n' + (info.stdout or '')
    if re.search(r'^Signature=adhoc\s*$', combined, re.M):
        return True
    if re.search(r'^Authority=.+$', combined, re.M):
        return False
    req = subprocess.run(
        ['/usr/bin/codesign', '-dr', '-', str(bundle_path)],
        capture_output=True,
        text=True,
    )
    designated = ((req.stdout or '') + '\n' + (req.stderr or '')).lower()
    return 'cdhash' in designated


def find_adhoc_nested_apps(app_path: Path) -> list[str]:
    adhoc: list[str] = []
    for nested in list_nested_apps(app_path):
        if is_adhoc_signed(nested):
            adhoc.append(nested.relative_to(app_path).as_posix())
    return adhoc


def format_signing_report(signing: dict, sign_info: dict) -> dict:
    payload = {**signing, 'mode': sign_info['mode']}
    if sign_info.get('reason'):
        payload['reason'] = sign_info['reason']
    if sign_info.get('upgradedHelpers'):
        payload['upgradedHelpers'] = sign_info['upgradedHelpers']
    return payload


def sign_bundle(staged: Path, identity: str, keychain: Path | None = None):
    t0 = time.monotonic()
    base_cmd = ['/usr/bin/codesign', '--force', '--sign', identity]
    if keychain is not None:
        base_cmd.extend(['--keychain', str(keychain)])

    adhoc_helpers = find_adhoc_nested_apps(staged) if identity != '-' else []
    reason = None
    if adhoc_helpers:
        # Sign only ad-hoc nested Helper apps inside-out + outer bundle so Electron Framework.framework stays untouched
        # (re-signing Electron Framework via --deep alters chrome_crashpad_handler and triggers endpoint security alerts).
        for rel_helper in adhoc_helpers:
            helper_app = staged / rel_helper
            helper_macos = helper_app / 'Contents/MacOS'
            if helper_macos.is_dir():
                for helper_bin in sorted(helper_macos.iterdir(), key=lambda p: p.name):
                    if helper_bin.is_file() and not helper_bin.is_symlink():
                        bin_res = subprocess.run([*base_cmd, str(helper_bin)], capture_output=True, text=True)
                        if bin_res.returncode != 0:
                            raise RuntimeError(f'codesign 内嵌 Helper 可执行文件签名失败（{helper_bin.name}）：{bin_res.stderr or bin_res.stdout}')
            helper_res = subprocess.run([*base_cmd, str(helper_app)], capture_output=True, text=True)
            if helper_res.returncode != 0:
                raise RuntimeError(f'codesign 内嵌 Helper 签名失败（{rel_helper}）：{helper_res.stderr or helper_res.stdout}')
        outer = subprocess.run([*base_cmd, str(staged)], capture_output=True, text=True)
        if outer.returncode == 0:
            verify = subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(staged)], capture_output=True, text=True)
            if verify.returncode == 0:
                return {
                    'seconds': round(time.monotonic() - t0, 2),
                    'mode': 'targeted-helpers',
                    'reason': 'upgrade-adhoc-helpers',
                    'upgradedHelpers': adhoc_helpers,
                }
        reason = 'targeted-helpers-verify-fallback'
    else:
        # Re-sign only the outer bundle first (inner Frameworks/Helpers are untouched), then strictly verify the whole tree.
        outer = subprocess.run([*base_cmd, str(staged)], capture_output=True, text=True)
        if outer.returncode == 0:
            verify = subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(staged)], capture_output=True, text=True)
            if verify.returncode == 0:
                return {'seconds': round(time.monotonic() - t0, 2), 'mode': 'outer-only'}
        reason = 'outer-verify-fallback'

    deep = subprocess.run([*base_cmd[:2], '--deep', *base_cmd[2:], str(staged)], capture_output=True, text=True)
    if deep.returncode != 0:
        raise RuntimeError(f'codesign 签名失败：{deep.stderr or deep.stdout}')
    verify = subprocess.run(['/usr/bin/codesign', '--verify', '--deep', '--strict', str(staged)], capture_output=True, text=True)
    if verify.returncode != 0:
        raise RuntimeError(f'codesign 验签失败：{verify.stderr or verify.stdout}')
    result = {
        'seconds': round(time.monotonic() - t0, 2),
        'mode': 'deep',
        'reason': reason,
    }
    if adhoc_helpers:
        result['upgradedHelpers'] = adhoc_helpers
    return result


def capture_proxy_env(running_pid: int | None = None) -> dict[str, str]:
    """Preserve whitelisted local proxy env vars from macOS launchd GUI env, live app process, and caller env."""
    captured: dict[str, str] = {}
    for key in PROXY_ENV_WHITELIST:
        try:
            res = subprocess.run(['/bin/launchctl', 'getenv', key], capture_output=True, text=True, timeout=2)
            value = (res.stdout or '').strip()
            if res.returncode == 0 and value:
                captured[key] = value
        except Exception:
            pass
    if running_pid:
        try:
            raw = subprocess.check_output(
                ['/bin/ps', 'eww', '-p', str(running_pid), '-o', 'command='],
                text=True,
                stderr=subprocess.DEVNULL,
            )
            for token in raw.split():
                if '=' in token:
                    key, value = token.split('=', 1)
                    if key in PROXY_ENV_WHITELIST and value:
                        captured[key] = value
        except Exception:
            pass
    for key in PROXY_ENV_WHITELIST:
        value = os.environ.get(key)
        if value:
            captured[key] = value
    return captured


def cli_json(*arguments, cli_bin: Path | None = None, user_data_dir: Path | None = None):
    env = dict(os.environ)
    for key in ['ORCA_CLI_COMMAND', 'ORCA_USER_DATA_PATH', 'CODEX_WORKBENCH_DATA_DIR', 'ELECTRON_RUN_AS_NODE']:
        env.pop(key, None)
    executable = cli_bin or CLI_LINK
    if cli_bin is not None:
        env['ORCA_CLI_COMMAND'] = str(cli_bin)
    if user_data_dir is not None:
        env['CODEX_WORKBENCH_DATA_DIR'] = str(user_data_dir)
        env['ORCA_USER_DATA_PATH'] = str(user_data_dir / 'orca')
    res = subprocess.run([str(executable), *arguments, '--json'], env=env, capture_output=True, text=True, timeout=20)
    if res.returncode != 0:
        raise RuntimeError(res.stderr or res.stdout)
    data = json.loads(res.stdout)
    if data.get('ok') is False:
        raise RuntimeError(data['error'])
    return data.get('result', data)


def desktop_environment(preserved_proxy_env: dict[str, str] | None = None, isolated_data_dir: Path | None = None):
    env = dict(os.environ)
    for key in list(env):
        if key == 'CODEX_WORKBENCH_KEYCHAIN':
            continue
        if key.startswith('ORCA_') or key.startswith('CODEX_') or key == 'ELECTRON_RUN_AS_NODE':
            env.pop(key, None)
    if preserved_proxy_env:
        for key in PROXY_ENV_WHITELIST:
            if key in preserved_proxy_env:
                env[key] = preserved_proxy_env[key]
    if isolated_data_dir is not None:
        env['ORCA_BACKGROUND_LAUNCH'] = '1'
        env['CODEX_WORKBENCH_DATA_DIR'] = str(isolated_data_dir)
        env['ORCA_USER_DATA_PATH'] = str(isolated_data_dir / 'orca')
    return env


def find_running_app_pids(target_app: Path) -> list[int]:
    """Find live main Electron process PIDs launched from target_app/Contents/MacOS/CodexWorkbench."""
    expected_bin = str(target_app.expanduser().resolve() / 'Contents/MacOS/CodexWorkbench')
    raw_bin = str(target_app.expanduser() / 'Contents/MacOS/CodexWorkbench')
    targets = {expected_bin, raw_bin}
    try:
        output = subprocess.check_output(['/bin/ps', '-axo', 'pid=,command='], text=True, stderr=subprocess.DEVNULL)
    except Exception:
        return []
    pids: list[int] = []
    for line in output.splitlines():
        stripped = line.strip()
        if not stripped:
            continue
        parts = stripped.split(None, 1)
        if len(parts) != 2:
            continue
        pid_str, command = parts
        if not pid_str.isdigit():
            continue
        # Match exact main executable path (followed by end-of-line or space), excluding Helpers/Crashpad/sidecars.
        matched = any(
            command == candidate or command.startswith(candidate + ' ')
            for candidate in targets
        )
        if matched:
            pids.append(int(pid_str))
    return pids


def running_app_pid(
    *,
    cli_bin: Path | None = None,
    user_data_dir: Path | None = None,
    target_app: Path | None = None,
):
    executable = cli_bin or CLI_LINK
    if executable.exists():
        try:
            status = cli_json('status', cli_bin=cli_bin, user_data_dir=user_data_dir)
            if status['app']['running'] and status['app'].get('pid'):
                return int(status['app']['pid'])
        except Exception:
            pass
    if target_app is not None and user_data_dir is None:
        pids = find_running_app_pids(target_app)
        if pids:
            return pids[0]
    return None


def blocking_working_agents(*, cli_bin: Path | None = None, user_data_dir: Path | None = None, ignore_session_id: str | None = None):
    agents = cli_json('agent', 'list', cli_bin=cli_bin, user_data_dir=user_data_dir).get('agents', [])
    blocking = []
    for agent in agents:
        if agent.get('state') != 'working':
            continue
        if ignore_session_id and agent.get('orcaSessionId') == ignore_session_id:
            continue
        blocking.append(agent)
    return blocking


def wait_for_pid_exit(pid: int, timeout_seconds: float = 25.0) -> bool:
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        probe = subprocess.run(['/bin/ps', '-p', str(pid), '-o', 'stat='], capture_output=True, text=True)
        stat = (probe.stdout or '').strip()
        if probe.returncode != 0 or not stat or stat.startswith('Z'):
            return True
        time.sleep(0.2)
    return False


def quit_running_app(pid: int, target_app: Path, *, use_signal: bool = False):
    probe = subprocess.run(['/bin/ps', '-p', str(pid), '-o', 'command='], capture_output=True, text=True)
    command = (probe.stdout or '').strip()
    if probe.returncode != 0 or not command:
        return
    parts = command.split('.app/Contents/MacOS/', 1)
    if len(parts) != 2:
        raise RuntimeError('无法识别正在运行的应用包路径')
    bundle = Path(parts[0] + '.app')
    if app_id(bundle) != APP_ID:
        raise RuntimeError(f'拒绝退出非 CodexWorkbench 应用：{bundle}')
    if use_signal:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            return
        if wait_for_pid_exit(pid, timeout_seconds=20.0):
            return
        raise RuntimeError('隔离应用未能在超时时间内正常退出，本次未替换应用')
    script = 'tell application ' + json.dumps(str(bundle), ensure_ascii=False) + ' to quit'
    try:
        osa = subprocess.run(['/usr/bin/osascript', '-e', script], capture_output=True, text=True, timeout=10)
        if osa.returncode == 0 and wait_for_pid_exit(pid, timeout_seconds=15.0):
            return
    except (subprocess.TimeoutExpired, OSError):
        pass
    # Fallback to graceful SIGTERM when AppleScript Automation is denied or stalls in detached launchd.
    try:
        os.kill(pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    if wait_for_pid_exit(pid, timeout_seconds=20.0):
        return
    raise RuntimeError('应用未能在超时时间内正常退出，本次未替换已安装应用')


def atomic_symlink(link_path: Path, target: Path, stamp: str):
    link_path.parent.mkdir(parents=True, exist_ok=True)
    if link_path.exists() and not link_path.is_symlink():
        raise RuntimeError(f'拒绝覆盖非软链 CLI 文件：{link_path}')
    tmp_link = link_path.with_name(f'.orca-link-{stamp}-{os.getpid()}')
    tmp_link.symlink_to(target)
    tmp_link.replace(link_path)


def move_to_trash(path: Path, stamp: str):
    if not path.exists() and not path.is_symlink():
        return None
    TRASH.mkdir(exist_ok=True)
    target = TRASH / f'{path.stem}-fast-{stamp}.app'
    shutil.move(str(path), str(target))
    return str(target)


def launch_and_verify_app(
    target_app: Path,
    *,
    is_live_install: bool,
    background: bool,
    preserved_proxy: dict[str, str] | None,
    before: dict | None,
    isolated_data_dir: Path | None = None,
    log_path: Path | None = None,
):
    effective_log = log_path or (ROOT / 'build/installed-app.log')
    effective_log.parent.mkdir(parents=True, exist_ok=True)
    cmd = [str(target_app / 'Contents/MacOS/CodexWorkbench')]
    if background and isolated_data_dir is None:
        cmd.append('--orca-background-open')
    env = desktop_environment(preserved_proxy, isolated_data_dir=isolated_data_dir)
    with effective_log.open('ab') as log:
        process = subprocess.Popen(
            cmd,
            env=env,
            stdin=subprocess.DEVNULL,
            stdout=log,
            stderr=subprocess.STDOUT,
            start_new_session=True,
        )
    probe_cli = None if is_live_install else (target_app / 'Contents/Resources/bin/orca')
    ready = False
    for _ in range(60):
        if process.poll() is not None:
            raise RuntimeError(f'更新后应用启动退出：returncode={process.returncode}')
        try:
            status = cli_json('status', cli_bin=probe_cli, user_data_dir=isolated_data_dir)
            if status['runtime']['state'] == 'ready' and status['app']['pid'] == process.pid:
                ready = True
                break
        except Exception:
            pass
        time.sleep(1)
    if not ready:
        raise RuntimeError('应用已替换但等待就绪超时；请查看启动日志。本地无 Team ID 构建默认启用 mock keychain；检查是否设置了 CODEX_WORKBENCH_KEYCHAIN=system 或仍在运行旧入口。')
    bots_preserved = None
    groups_preserved = None
    if before and is_live_install:
        after = {
            'bots': cli_json('bot', 'api', '--method', 'bots.list')['bots'],
            'groups': cli_json('bot', 'api', '--method', 'bots.groups.list')['groups'],
        }
        if {b['id'] for b in before['bots']} != {b['id'] for b in after['bots']}:
            raise RuntimeError('更新后 Bot 列表发生异常变化')
        bots_preserved = len(after['bots'])
        groups_preserved = len(after['groups'])
    return {
        'ready': ready,
        'pid': process.pid,
        'botsPreserved': bots_preserved,
        'groupsPreserved': groups_preserved,
    }


def write_json_atomic(path: Path, payload: dict):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f'.{path.name}.{os.getpid()}.tmp')
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    tmp.replace(path)


def schedule_launchd_swap(plan: dict) -> dict:
    uid = os.getuid()
    label = plan['launchdLabel']
    plan_path = Path(plan['planPath'])
    plist_path = Path(plan['plistPath'])
    log_path = Path(plan['logPath'])
    log_path.parent.mkdir(parents=True, exist_ok=True)
    write_json_atomic(plan_path, plan)

    plist_data = {
        'Label': label,
        'ProgramArguments': [
            sys.executable,
            str(ROOT / 'scripts/fast_update.py'),
            '--apply-swap',
            str(plan_path),
        ],
        'RunAtLoad': True,
        'KeepAlive': False,
        'AbandonProcessGroup': True,
        'StandardOutPath': str(log_path),
        'StandardErrorPath': str(log_path),
        'WorkingDirectory': str(ROOT),
    }
    if os.environ.get('CODEX_WORKBENCH_KEYCHAIN'):
        plist_data['EnvironmentVariables'] = {
            'CODEX_WORKBENCH_KEYCHAIN': os.environ['CODEX_WORKBENCH_KEYCHAIN'],
        }
    plist_path.parent.mkdir(parents=True, exist_ok=True)
    with plist_path.open('wb') as stream:
        plistlib.dump(plist_data, stream)

    # Clear any stale label before bootstrapping.
    subprocess.run(
        ['/bin/launchctl', 'bootout', f'gui/{uid}/{label}'],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    boot = subprocess.run(
        ['/bin/launchctl', 'bootstrap', f'gui/{uid}', str(plist_path)],
        capture_output=True,
        text=True,
    )
    if boot.returncode != 0:
        raise RuntimeError(f'注册 launchd 脱壳切换任务失败：{boot.stderr or boot.stdout}')
    return {'uid': uid, 'label': label, 'plistPath': str(plist_path), 'planPath': str(plan_path)}


def apply_swap_plan(plan_path: Path):
    plan = json.loads(plan_path.read_text(encoding='utf-8'))
    target_app = Path(plan['targetApp'])
    staged_app = Path(plan['stagedApp'])
    staging_parent = Path(plan['stagingParent'])
    report_path = Path(plan['reportPath'])
    override_file = Path(plan['overrideFile'])
    isolated_data_dir = Path(plan['isolatedDataDir']) if plan.get('isolatedDataDir') else None
    is_live_install = bool(plan['isLiveInstall'])
    stamp = plan['stamp']
    old_pid = plan.get('oldPid')
    delay_seconds = float(plan.get('delaySeconds', 2.0))
    label = plan['launchdLabel']
    plist_path = Path(plan['plistPath'])
    uid = os.getuid()

    report = {
        'ok': False,
        'mode': 'detached-swap-applied',
        'only': plan.get('only'),
        'targetApp': str(target_app),
        'isLiveInstall': is_live_install,
        'signing': plan.get('signing'),
        'repack': plan.get('repack'),
        'oldPid': old_pid,
        'newPid': None,
        'swapPid': os.getpid(),
        'swapPpid': os.getppid(),
        'preservedProxyKeys': sorted((plan.get('preservedProxyEnv') or {}).keys()),
        'retiredToTrash': None,
        'ready': False,
        'botsPreserved': None,
        'groupsPreserved': None,
        'timings': dict(plan.get('timings') or {}),
        'error': None,
    }
    t_swap = time.monotonic()
    try:
        if delay_seconds > 0:
            time.sleep(delay_seconds)
        if not staged_app.exists() or app_id(staged_app) != APP_ID:
            raise RuntimeError(f'脱壳切换找不到已验签的暂存应用：{staged_app}')
        pids_to_quit: list[int] = []
        if old_pid:
            pids_to_quit.append(int(old_pid))
        if is_live_install:
            for live_pid in find_running_app_pids(target_app):
                if live_pid not in pids_to_quit:
                    pids_to_quit.append(live_pid)
        if pids_to_quit and not report.get('oldPid'):
            report['oldPid'] = pids_to_quit[0]
        for target_pid in pids_to_quit:
            quit_running_app(target_pid, target_app, use_signal=not is_live_install)

        retired_to = move_to_trash(target_app, stamp) if is_live_install else None
        if not is_live_install and target_app.exists():
            shutil.rmtree(target_app)
        staged_app.rename(target_app)
        try:
            staging_parent.rmdir()
        except OSError:
            shutil.rmtree(staging_parent, ignore_errors=True)
        report['retiredToTrash'] = retired_to

        if is_live_install:
            atomic_symlink(CLI_LINK, target_app / 'Contents/Resources/bin/orca', stamp)
            remove_cli_override(override_file)
            subprocess.run([LSREGISTER, '-f', str(target_app)], check=True)

        if not plan.get('noLaunch') and (is_live_install or isolated_data_dir is not None):
            launch_info = launch_and_verify_app(
                target_app,
                is_live_install=is_live_install,
                background=bool(plan.get('background')),
                preserved_proxy=plan.get('preservedProxyEnv') or {},
                before=plan.get('before'),
                isolated_data_dir=isolated_data_dir,
            )
            report['ready'] = launch_info['ready']
            report['newPid'] = launch_info['pid']
            report['botsPreserved'] = launch_info['botsPreserved']
            report['groupsPreserved'] = launch_info['groupsPreserved']

        report['asarSha256'] = hashlib.sha256((target_app / 'Contents/Resources/app.asar').read_bytes()).hexdigest()
        report['timings']['swapSeconds'] = round(time.monotonic() - t_swap, 2)
        report['ok'] = True
    except Exception as exc:
        report['error'] = str(exc)
        report['timings']['swapSeconds'] = round(time.monotonic() - t_swap, 2)
        shutil.rmtree(staging_parent, ignore_errors=True)
        raise
    finally:
        write_json_atomic(report_path, report)
        for temp_file in (plan_path, plist_path):
            try:
                if temp_file.exists():
                    temp_file.unlink()
            except OSError:
                pass
        # Self-bootout slightly after exiting so no completed launchd job lingers.
        subprocess.Popen(
            ['/bin/sh', '-c', f'sleep 1; /bin/launchctl bootout gui/{uid}/{label} >/dev/null 2>&1 || true'],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--only', choices=['all', 'main', 'renderer', 'cli'], default='all', help='增量编译与替换范围')
    parser.add_argument('--target-app', type=Path, default=DEFAULT_TARGET_APP, help='目标 CodexWorkbench.app 路径')
    parser.add_argument('--skip-build', action='store_true', help='跳过编译，直接将现有 orca/out 写入目标应用')
    parser.add_argument('--no-launch', action='store_true', help='更新后不自动启动应用')
    parser.add_argument('--background', action='store_true', help='后台启动不激活前台窗口')
    parser.add_argument('--detached-swap', action='store_true', help='两段式脱壳安全切换：先同步编译验签，再交由独立 launchd 任务退出旧包、原子替换并拉起新版')
    parser.add_argument('--swap-delay', type=float, default=2.0, help='配合 --detached-swap 使用：移交 launchd 后延迟几秒再退出旧应用（默认 2 秒）')
    parser.add_argument('--apply-swap', type=Path, default=None, help=argparse.SUPPRESS)
    parser.add_argument('--isolated-data-dir', type=Path, default=None, help='隔离测试数据目录（配合非正式 --target-app 做完整脱壳重启验收）')
    parser.add_argument('--report-file', type=Path, default=DEFAULT_REPORT_PATH, help='脱壳切换最终回执 JSON 路径')
    parser.add_argument('--link-source', action='store_true', help='配合 --only cli 使用：切到源码 CLI（终端 + 运行中 Bot 均免重启生效）')
    parser.add_argument('--restore-packaged', action='store_true', help='恢复终端与运行中 Bot 指向已安装 CodexWorkbench.app 内的打包版 CLI')
    parser.add_argument('--cli-status', action='store_true', help='查看当前终端与运行中 Bot 的 CLI 指向及热切换状态')
    parser.add_argument('--override-file', type=Path, default=DEFAULT_CLI_OVERRIDE_FILE, help='CLI 包外热切换指针文件路径（默认写入正式工作台目录）')
    parser.add_argument('--sign-identity', default=None, help='覆盖签名身份（默认自动读取本机证书）')
    parser.add_argument('--keychain', type=Path, default=None, help='自定义签名钥匙串路径（测试用）')
    parser.add_argument('--force', action='store_true', help='忽略其他 working 状态 agent 检查')
    parser.add_argument('--dry-run', action='store_true', help='仅输出计划，不执行修改')
    parser.add_argument('--json', action='store_true', help='输出 JSON 报告')
    args = parser.parse_args()

    if sys.platform != 'darwin':
        parser.error('fast_update 仅支持 macOS')

    if args.apply_swap is not None:
        apply_swap_plan(args.apply_swap.expanduser().resolve())
        return

    stamp = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y%m%dT%H%M%S')
    target_app = args.target_app.expanduser().resolve()
    override_file = args.override_file.expanduser()
    isolated_data_dir = args.isolated_data_dir.expanduser().resolve() if args.isolated_data_dir else None
    report_file = args.report_file.expanduser().resolve()
    is_live_install = target_app == DEFAULT_TARGET_APP.resolve()
    if isolated_data_dir is not None and is_live_install:
        parser.error('--isolated-data-dir 只能配合隔离的 --target-app 使用')
    supports_bot_override = launcher_supports_cli_override(target_app)

    if args.cli_status:
        current_link = str(CLI_LINK.readlink()) if CLI_LINK.is_symlink() else (str(CLI_LINK) if CLI_LINK.exists() else None)
        override_target = read_cli_override(override_file)
        override_exists = bool(override_target and Path(override_target).is_file())
        bots_use_source = bool(supports_bot_override and override_exists)
        status_report = {
            'targetApp': str(target_app),
            'cliLink': str(CLI_LINK),
            'cliLinkTarget': current_link,
            'overrideFile': str(override_file),
            'overrideTarget': override_target,
            'overrideTargetExists': override_exists,
            'appLauncherSupportsBotOverride': supports_bot_override,
            'botsUseSourceCli': bots_use_source,
        }
        if args.json:
            print(json.dumps(status_report, ensure_ascii=False, indent=2))
        else:
            print(f'终端 CLI 软链 ({CLI_LINK})：{current_link or "未配置"}')
            print(f'包外 Bot 开关 ({override_file})：{override_target or "未开启（使用正式包内 CLI）"}')
            if supports_bot_override:
                mode_desc = '源码直连（免重启实时生效）' if bots_use_source else '正式打包版'
                print(f'✅ 已安装 App 支持 Bot 免重启 CLI 热切换，当前运行中 Bot 使用：{mode_desc}')
            else:
                print('⚠️  当前已安装 App 的 bin/orca 尚未刷入包外开关，请先执行一次：python3 scripts/fast_update.py --only cli')
        return

    if args.restore_packaged:
        packaged_cli = target_app / 'Contents/Resources/bin/orca'
        if not packaged_cli.exists():
            raise RuntimeError(f'未找到已安装应用的 CLI：{packaged_cli}')
        removed_override = False
        if not args.dry_run:
            atomic_symlink(CLI_LINK, packaged_cli, stamp)
            removed_override = remove_cli_override(override_file)
        out = {
            'mode': 'restore-packaged-cli',
            'cliLink': str(CLI_LINK),
            'target': str(packaged_cli),
            'overrideFile': str(override_file),
            'removedOverride': removed_override,
            'dryRun': args.dry_run,
        }
        print(json.dumps(out, ensure_ascii=False, indent=2) if args.json else f'✅ 已恢复终端与运行中 Bot 使用打包版 CLI：{packaged_cli}')
        return

    if args.link_source:
        if args.only != 'cli':
            parser.error('--link-source 仅配合 --only cli 使用')
        if not DEV_CLI_SHIM.exists():
            raise RuntimeError(f'缺少源码 CLI shim：{DEV_CLI_SHIM}')
        if args.dry_run:
            out = {
                'mode': 'cli-source-link',
                'only': 'cli',
                'skipBuild': args.skip_build,
                'cliLink': str(CLI_LINK),
                'target': str(DEV_CLI_SHIM),
                'overrideFile': str(override_file),
                'overrideTarget': str(SOURCE_CLI_ENTRY),
                'appLauncherSupportsBotOverride': supports_bot_override,
                'restartsApp': False,
            }
            print(json.dumps(out, ensure_ascii=False, indent=2))
            return
        build_seconds = 0.0 if args.skip_build else run_build_target('cli', quiet_stdout=args.json)
        if not SOURCE_CLI_ENTRY.is_file():
            raise RuntimeError(f'编译完成后未找到 CLI 入口：{SOURCE_CLI_ENTRY}')
        DEV_CLI_SHIM.chmod(0o755)
        atomic_symlink(CLI_LINK, DEV_CLI_SHIM, stamp)
        write_cli_override(override_file, SOURCE_CLI_ENTRY)
        out = {
            'mode': 'cli-source-link',
            'only': 'cli',
            'buildSeconds': build_seconds,
            'cliLink': str(CLI_LINK),
            'target': str(DEV_CLI_SHIM),
            'overrideFile': str(override_file),
            'overrideTarget': str(SOURCE_CLI_ENTRY.resolve()),
            'appLauncherSupportsBotOverride': supports_bot_override,
            'botsLiveEffective': supports_bot_override,
            'restartsApp': False,
        }
        if args.json:
            print(json.dumps(out, ensure_ascii=False, indent=2))
        else:
            if supports_bot_override:
                print(f'✅ CLI 增量编译完成（{build_seconds}s），外部终端与运行中的客户端 Bot 均已实时切到最新源码 CLI，无需重启客户端。')
            else:
                print(f'✅ CLI 增量编译完成（{build_seconds}s），外部终端已生效并已写入包外开关。')
                print('⚠️  当前已安装的 CodexWorkbench.app 尚未刷入新版 bin/orca，请先执行一次：python3 scripts/fast_update.py --only cli')
                print('   刷入这一次后，以后再改 CLI 运行 `npm run update:cli` 就能免重启让运行中的 Bot 立刻生效。')
        return

    if not target_app.exists() or app_id(target_app) != APP_ID:
        raise RuntimeError(f'目标路径不是有效的已安装 CodexWorkbench.app：{target_app}（首次请先执行一次全量 npm run build）')

    signing = resolve_signing_identity(args.sign_identity, args.keychain)
    if args.dry_run:
        target_identity = signing.get('identity') or '-'
        adhoc_helpers = find_adhoc_nested_apps(target_app) if target_identity != '-' else []
        plan = {
            'mode': 'detached-swap' if args.detached_swap else 'fast-update',
            'only': args.only,
            'skipBuild': args.skip_build,
            'targetApp': str(target_app),
            'isLiveInstall': is_live_install,
            'isolatedDataDir': str(isolated_data_dir) if isolated_data_dir else None,
            'detachedSwap': args.detached_swap,
            'swapDelaySeconds': args.swap_delay if args.detached_swap else 0.0,
            'reportFile': str(report_file),
            'signing': {
                **signing,
                'plannedMode': 'targeted-helpers' if adhoc_helpers else 'outer-only',
                'adhocNestedHelpers': adhoc_helpers,
                'willUpgradeAdhocHelpers': bool(adhoc_helpers),
            },
            'launchAfterUpdate': not args.no_launch,
        }
        print(json.dumps(plan, ensure_ascii=False, indent=2))
        return

    timings = {}
    t_total = time.monotonic()

    if not args.skip_build:
        timings['compileSeconds'] = run_build_target(args.only, quiet_stdout=args.json)
    else:
        timings['compileSeconds'] = 0.0

    before = None
    pid = None
    probe_cli = None if is_live_install else (target_app / 'Contents/Resources/bin/orca')
    if is_live_install or isolated_data_dir is not None:
        pid = running_app_pid(cli_bin=probe_cli, user_data_dir=isolated_data_dir, target_app=target_app)
        if pid and is_live_install:
            # In detached-swap mode, exclude the caller's own agent session while still blocking on any other working Bot/worker.
            ignore_sid = os.environ.get('ORCA_AGENT_SESSION_ID') if args.detached_swap else None
            blocking = blocking_working_agents(ignore_session_id=ignore_sid)
            if not args.force and blocking:
                names = ', '.join(
                    f'{a.get("workspace") or a.get("title") or a.get("orcaSessionId")}'
                    for a in blocking
                )
                raise RuntimeError(f'仍有其他 Agent 处于 working 状态（{names}）；请等待完成或显式传入 --force 后再更新')
            before = {
                'bots': cli_json('bot', 'api', '--method', 'bots.list')['bots'],
                'groups': cli_json('bot', 'api', '--method', 'bots.groups.list')['groups'],
            }

    preserved_proxy = capture_proxy_env(pid)
    temporary = Path(tempfile.mkdtemp(prefix='.workbench-fast-', suffix='.noindex', dir=target_app.parent))
    staged = temporary / target_app.name
    try:
        t_clone = time.monotonic()
        clone_bundle(target_app, staged)
        timings['cloneSeconds'] = round(time.monotonic() - t_clone, 2)

        t_repack = time.monotonic()
        repack_proc = subprocess.run(
            [
                'node', str(ROOT / 'scripts/repack_app_asar.mjs'),
                '--resources-dir', str(staged / 'Contents/Resources'),
                '--scope', args.only,
            ],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
        )
        if repack_proc.returncode != 0:
            raise RuntimeError(f'repack_app_asar 失败：\n{repack_proc.stderr or repack_proc.stdout}')
        timings['repackSeconds'] = round(time.monotonic() - t_repack, 2)
        repack_info = json.loads(repack_proc.stdout.strip().splitlines()[-1])

        sign_info = sign_bundle(staged, signing['identity'] or '-', args.keychain)
        timings['signSeconds'] = sign_info['seconds']
        signing_report = format_signing_report(signing, sign_info)

        if args.detached_swap:
            timings['prepareSeconds'] = round(time.monotonic() - t_total, 2)
            launchd_label = f'local.codex.workbench.swap.{stamp}.{os.getpid()}'
            swap_dir = ROOT / 'build'
            swap_dir.mkdir(parents=True, exist_ok=True)
            plan_path = swap_dir / f'.fast-update-plan-{stamp}-{os.getpid()}.json'
            plist_path = swap_dir / f'.fast-update-{stamp}-{os.getpid()}.plist'
            log_path = DEFAULT_SWAP_LOG_PATH if is_live_install else (report_file.parent / f'swap-{stamp}.log')
            swap_plan = {
                'only': args.only,
                'stamp': stamp,
                'targetApp': str(target_app),
                'stagedApp': str(staged),
                'stagingParent': str(temporary),
                'isLiveInstall': is_live_install,
                'isolatedDataDir': str(isolated_data_dir) if isolated_data_dir else None,
                'oldPid': pid,
                'delaySeconds': max(0.0, args.swap_delay),
                'noLaunch': args.no_launch,
                'background': args.background or (isolated_data_dir is not None),
                'overrideFile': str(override_file),
                'preservedProxyEnv': preserved_proxy,
                'before': before,
                'signing': signing_report,
                'repack': repack_info,
                'timings': timings,
                'reportPath': str(report_file),
                'logPath': str(log_path),
                'planPath': str(plan_path),
                'plistPath': str(plist_path),
                'launchdLabel': launchd_label,
            }
            scheduled = schedule_launchd_swap(swap_plan)
            result = {
                'ok': True,
                'mode': 'detached-swap-scheduled',
                'only': args.only,
                'targetApp': str(target_app),
                'isLiveInstall': is_live_install,
                'oldPid': pid,
                'delaySeconds': swap_plan['delaySeconds'],
                'launchd': scheduled,
                'reportFile': str(report_file),
                'logFile': str(log_path),
                'preservedProxyKeys': sorted(preserved_proxy.keys()),
                'signing': signing_report,
                'repack': repack_info,
                'timings': timings,
            }
            if args.json:
                print(json.dumps(result, ensure_ascii=False, indent=2))
            else:
                print(
                    f'✅ 新包已编好并验签通过（{timings["prepareSeconds"]}s，签名={signing["name"]} / {sign_info["mode"]}），'
                    f'已移交独立 launchd 任务（{launchd_label}）将在 {swap_plan["delaySeconds"]}s 后安全重启并替换为新版。'
                )
                if sign_info.get('upgradedHelpers'):
                    if sign_info['mode'] == 'targeted-helpers':
                        print(f'   已自动定向签齐 {len(sign_info["upgradedHelpers"])} 个遗留 ad-hoc 内嵌 Helper（未触碰 Electron Framework）。')
                    else:
                        print(f'   已自动通过 --deep 回退签齐 {len(sign_info["upgradedHelpers"])} 个遗留 ad-hoc 内嵌 Helper。')
                print(f'   结果回执将写入：{report_file}')
            return

        if pid:
            quit_running_app(pid, target_app, use_signal=not is_live_install)

        retired_to = move_to_trash(target_app, stamp) if is_live_install else None
        if not is_live_install and target_app.exists():
            shutil.rmtree(target_app)
        staged.rename(target_app)
        temporary.rmdir()
    except Exception:
        shutil.rmtree(temporary, ignore_errors=True)
        raise

    if is_live_install:
        atomic_symlink(CLI_LINK, target_app / 'Contents/Resources/bin/orca', stamp)
        remove_cli_override(override_file)
        subprocess.run([LSREGISTER, '-f', str(target_app)], check=True)

    ready = False
    new_pid = None
    bots_preserved = None
    groups_preserved = None
    if not args.no_launch and (is_live_install or isolated_data_dir is not None):
        launch_info = launch_and_verify_app(
            target_app,
            is_live_install=is_live_install,
            background=args.background or (isolated_data_dir is not None),
            preserved_proxy=preserved_proxy,
            before=before,
            isolated_data_dir=isolated_data_dir,
        )
        ready = launch_info['ready']
        new_pid = launch_info['pid']
        bots_preserved = launch_info['botsPreserved']
        groups_preserved = launch_info['groupsPreserved']

    timings['totalSeconds'] = round(time.monotonic() - t_total, 2)
    report = {
        'ok': True,
        'mode': 'fast-update',
        'only': args.only,
        'targetApp': str(target_app),
        'isLiveInstall': is_live_install,
        'oldPid': pid,
        'newPid': new_pid,
        'preservedProxyKeys': sorted(preserved_proxy.keys()),
        'signing': signing_report,
        'repack': repack_info,
        'asarSha256': hashlib.sha256((target_app / 'Contents/Resources/app.asar').read_bytes()).hexdigest(),
        'retiredToTrash': retired_to,
        'ready': ready,
        'botsPreserved': bots_preserved,
        'groupsPreserved': groups_preserved,
        'timings': timings,
    }
    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print(f'✅ 增量更新完成（scope={args.only}，总耗时 {timings["totalSeconds"]}s，签名={signing["name"]} / {sign_info["mode"]}）')
        if sign_info.get('upgradedHelpers'):
            if sign_info['mode'] == 'targeted-helpers':
                print(f'   已自动定向签齐 {len(sign_info["upgradedHelpers"])} 个遗留 ad-hoc 内嵌 Helper（未触碰 Electron Framework）。')
            else:
                print(f'   已自动通过 --deep 回退签齐 {len(sign_info["upgradedHelpers"])} 个遗留 ad-hoc 内嵌 Helper。')
        if signing.get('isAdhoc'):
            print('⚠️  本次为 ad-hoc 签名；本地无 Team ID 构建默认使用固定 Chromium 密钥，免 Safe Storage 弹窗但不提供系统钥匙串保护。')


if __name__ == '__main__':
    main()
