#!/usr/bin/env python3
"""Install one current workbench and retire duplicate application bundles to Trash."""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
APP_ID = 'local.codex.expression-client'
LEGACY_HELPER_ID = 'local.codex.expression-helper.poc'
NAMES = {'CodexWorkbench.app', 'CodexExpressionClient.app', 'CodexExpressionHelper.app'}
DESTINATION = Path.home() / 'Applications/CodexWorkbench.app'
DEFAULT_SOURCE = ROOT / 'build/package.noindex/mac-arm64/CodexWorkbench.app'
CLI = Path.home() / '.local/bin/orca'
CLI_OVERRIDE_FILE = Path.home() / 'Library/Application Support/CodexExpressionClient/dev-cli-override.path'
LSREGISTER = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
TRASH = Path.home() / '.Trash'


def app_id(path):
    try:
        with (path / 'Contents/Info.plist').open('rb') as stream:
            return plistlib.load(stream).get('CFBundleIdentifier')
    except (OSError, ValueError):
        return None


def owned_app(path):
    return path.name in NAMES and app_id(path) in {APP_ID, LEGACY_HELPER_ID}


def registrations():
    output = subprocess.check_output([LSREGISTER, '-dump'], text=True, errors='replace')
    found = set()
    for block in re.split(r'\n-{20,}\n', output):
        identifier = re.search(r'^identifier:\s+(\S+)', block, re.M)
        location = re.search(r'^path:\s+(.+)', block, re.M)
        if identifier and location and identifier.group(1) in {APP_ID, LEGACY_HELPER_ID}:
            found.add(Path(re.sub(r'\s+\(0x[0-9a-fA-F]+\)$', '', location.group(1))))
    return found


def application_copies(indexed):
    found = set()
    for root in [ROOT, Path.home() / 'Applications', Path('/Applications')]:
        for directory, directories, _ in os.walk(root):
            directories[:] = [name for name in directories if name not in {'node_modules', '.git', '.cache'}]
            path = Path(directory)
            if path.suffix == '.app':
                if owned_app(path):
                    found.add(path)
                directories[:] = []
    found.update(path for path in indexed if TRASH not in path.parents and owned_app(path))
    return found


def unregister(path):
    subprocess.run([LSREGISTER, '-u', str(path)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)


def move_to_trash(path, report):
    if not path.exists() and not path.is_symlink():
        return
    if not owned_app(path):
        raise RuntimeError(f'Refusing to move an unrelated bundle: {path}')
    unregister(path)
    TRASH.mkdir(exist_ok=True)
    target = TRASH / f'{path.stem}-{report["stamp"]}-{len(report["retired"]):02d}.app'
    if target.exists():
        raise FileExistsError(target)
    shutil.move(str(path), str(target))
    report['retired'].append({'from': str(path), 'trash': str(target)})


def cli(*arguments):
    environment = dict(os.environ)
    for key in ['ORCA_CLI_COMMAND', 'ORCA_USER_DATA_PATH', 'CODEX_WORKBENCH_DATA_DIR', 'ELECTRON_RUN_AS_NODE']:
        environment.pop(key, None)
    response = subprocess.run([str(CLI), *arguments, '--json'], env=environment, capture_output=True, text=True, timeout=10)
    if response.returncode:
        raise RuntimeError(response.stderr or response.stdout)
    data = json.loads(response.stdout)
    if data.get('ok') is False:
        raise RuntimeError(data['error'])
    return data.get('result', data)


PROXY_ENV_WHITELIST = (
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY',
    'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy',
)


def capture_proxy_env(running_pid=None):
    captured = {}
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
            raw = subprocess.check_output(['/bin/ps', 'eww', '-p', str(running_pid), '-o', 'command='], text=True, stderr=subprocess.DEVNULL)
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


def desktop_environment(preserved_proxy=None):
    environment = dict(os.environ)
    for key in list(environment):
        if key == 'CODEX_WORKBENCH_KEYCHAIN':
            continue
        if key.startswith('ORCA_') or key.startswith('CODEX_') or key == 'ELECTRON_RUN_AS_NODE':
            environment.pop(key, None)
    if preserved_proxy:
        for key in PROXY_ENV_WHITELIST:
            if key in preserved_proxy:
                environment[key] = preserved_proxy[key]
    return environment


def desktop_launch_command(background=False):
    command = [str(DESTINATION / 'Contents/MacOS/CodexWorkbench')]
    if background:
        # Only defer initial focus; ORCA_BACKGROUND_LAUNCH also blocks later Dock/tray reveals.
        command.append('--orca-background-open')
    return command


def running_app():
    status = cli('status')
    return status['app']['pid'] if status['app']['running'] else None


def quit_current(pid):
    command = subprocess.check_output(['ps', '-p', str(pid), '-o', 'command='], text=True).strip()
    executable = command.split('.app/Contents/MacOS/', 1)
    if len(executable) != 2:
        raise RuntimeError('Cannot identify the running application bundle')
    bundle = Path(executable[0] + '.app')
    if not owned_app(bundle):
        raise RuntimeError(f'Refusing to quit an unrelated application: {bundle}')
    # AppleEvent Quit retains the app's unsaved-draft and active-session protections.
    script = 'tell application ' + json.dumps(str(bundle), ensure_ascii=False) + ' to quit'
    subprocess.run(['osascript', '-e', script], check=True, timeout=25)
    for _ in range(100):
        if subprocess.run(['ps', '-p', str(pid), '-o', 'pid='], capture_output=True).returncode:
            return
        time.sleep(.2)
    raise RuntimeError('The app has not completed normal quit; no installed bundle was replaced')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source', type=Path, default=DEFAULT_SOURCE)
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--background', action='store_true', help='Start without activating the desktop window')
    parser.add_argument('--restart-dock', action='store_true', help='Restart macOS Dock after installation')
    args = parser.parse_args()
    if sys.platform != 'darwin':
        parser.error('This installer manages macOS application bundles only')
    indexed = registrations()
    copies = application_copies(indexed)
    if args.dry_run:
        print(json.dumps({'install': str(DESTINATION), 'source': str(args.source), 'retire': sorted(str(path) for path in copies if path != DESTINATION), 'unregister': sorted(str(path) for path in indexed if path != DESTINATION)}, ensure_ascii=False, indent=2))
        return
    if app_id(args.source) != APP_ID or args.source == DESTINATION:
        raise RuntimeError('Source must be a verified workbench build, separate from its installation')
    if CLI.exists() and not CLI.is_symlink():
        raise RuntimeError(f'Will not replace an unmanaged CLI at {CLI}')
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(args.source)], check=True)
    stamp = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y%m%dT%H%M%S')
    report = {'stamp': stamp, 'installed': str(DESTINATION), 'retired': [], 'ready': False}
    report_path = ROOT / 'build/app-install-report.json'
    before = None
    pid = None
    if CLI.exists():
        pid = running_app()
        if pid:
            if any(agent.get('state') == 'working' for agent in cli('agent', 'list')['agents']):
                raise RuntimeError('An agent is still working; finish that work before replacing the app')
            before = {'bots': cli('bot', 'api', '--method', 'bots.list')['bots'], 'groups': cli('bot', 'api', '--method', 'bots.groups.list')['groups']}
    preserved_proxy = capture_proxy_env(pid)
    DESTINATION.parent.mkdir(parents=True, exist_ok=True)
    temporary = Path(tempfile.mkdtemp(prefix='.workbench-install-', suffix='.noindex', dir=DESTINATION.parent))
    staged = temporary / 'CodexWorkbench.app'
    clone = subprocess.run(['/bin/cp', '-cR', str(args.source), str(staged)], capture_output=True)
    if clone.returncode != 0:
        if staged.exists():
            shutil.rmtree(staged)
        subprocess.run(['/usr/bin/ditto', str(args.source), str(staged)], check=True)
    subprocess.run(['codesign', '--verify', '--deep', '--strict', str(staged)], check=True)
    if pid:
        quit_current(pid)
    if DESTINATION.exists():
        move_to_trash(DESTINATION, report)
    staged.rename(DESTINATION)
    temporary.rmdir()
    CLI.parent.mkdir(parents=True, exist_ok=True)
    cli_link = CLI.with_name(f'.orca-install-{stamp}-{os.getpid()}')
    cli_link.symlink_to(DESTINATION / 'Contents/Resources/bin/orca')
    cli_link.replace(CLI)
    if CLI_OVERRIDE_FILE.exists():
        CLI_OVERRIDE_FILE.unlink()
    for path in sorted(copies):
        same_installed_bundle = path.exists() and not path.is_symlink() and path.samefile(DESTINATION)
        if path != DESTINATION and not same_installed_bundle:
            move_to_trash(path, report)
    for path in indexed | registrations():
        if path != DESTINATION:
            unregister(path)
    subprocess.run([LSREGISTER, '-f', str(DESTINATION)], check=True)
    subprocess.run(['mdimport', str(DESTINATION)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    if args.restart_dock and not args.background:
        subprocess.run(['killall', 'Dock'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    environment = desktop_environment(preserved_proxy)
    log = (ROOT / 'build/installed-app.log').open('ab')
    process = subprocess.Popen(desktop_launch_command(args.background), env=environment, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    for _ in range(60):
        if process.poll() is not None:
            raise RuntimeError(f'Installed app exited: {process.returncode}')
        try:
            status = cli('status')
            if status['runtime']['state'] == 'ready' and status['app']['pid'] == process.pid:
                report['ready'] = True
                break
        except (RuntimeError, subprocess.SubprocessError):
            pass
        time.sleep(1)
    if report['ready'] and before:
        after = {'bots': cli('bot', 'api', '--method', 'bots.list')['bots'], 'groups': cli('bot', 'api', '--method', 'bots.groups.list')['groups']}
        if {bot['id'] for bot in before['bots']} != {bot['id'] for bot in after['bots']}:
            raise RuntimeError('Bot roster changed during installation')
        for old in before['groups']:
            new = next(group for group in after['groups'] if group['id'] == old['id'])
            for field in ['members', 'remoteMembers', 'threads', 'topicExcludedMembers']:
                default = {} if field == 'topicExcludedMembers' else []
                if (old.get(field) or default) != (new.get(field) or default):
                    raise RuntimeError(f'Group data changed: {old["name"]} / {field}')
        for old in before['bots']:
            new = next(bot for bot in after['bots'] if bot['id'] == old['id'])
            if any(old.get(field) != new.get(field) for field in ['name', 'agent', 'launch', 'permissionMode', 'skillProjects']):
                raise RuntimeError(f'Bot configuration changed: {old["name"]}')
        report['botsPreserved'] = len(after['bots'])
        report['groupsPreserved'] = len(after['groups'])
    for path in registrations():
        if path != DESTINATION:
            unregister(path)
    subprocess.run([LSREGISTER, '-gc'], check=True)
    report['remainingApps'] = [str(path) for path in application_copies(registrations())]
    report['asarSha256'] = hashlib.sha256((DESTINATION / 'Contents/Resources/app.asar').read_bytes()).hexdigest()
    report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    print(json.dumps({'installed': str(DESTINATION), 'retired': len(report['retired']), 'ready': report['ready'], 'remainingApps': report['remainingApps']}, ensure_ascii=False))
    if not report['ready']:
        raise RuntimeError('App installed; startup is still pending. Check startup logs and CODEX_WORKBENCH_KEYCHAIN; local builds without an Apple Team ID default to the mock keychain.')


if __name__ == '__main__':
    main()
