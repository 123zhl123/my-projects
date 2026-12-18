#!/usr/bin/env python3
"""Create or inspect a persistent local macOS code-signing certificate for CodexWorkbench."""
from __future__ import annotations
import argparse
import json
import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile

DEFAULT_CERT_NAME = 'CodexWorkbench Local Signing'
DEFAULT_APP_PATH = Path('/Applications/Orca.app') if Path('/Applications/Orca.app').exists() else (Path.home() / 'Applications/CodexWorkbench.app')
DEFAULT_KEYCHAIN = Path.home() / 'Library/Keychains/login.keychain-db'
IDENTITY_RE = re.compile(
    r'^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"([^"]+)"(?:\s+\(([^)]+)\))?\s*$',
    re.M,
)


def run(args, *, check=True, capture=True):
    return subprocess.run(
        args,
        check=check,
        capture_output=capture,
        text=True,
    )


def find_identities(keychain: Path | None = None, *, valid_only: bool = True):
    cmd = ['/usr/bin/security', 'find-identity']
    if valid_only:
        cmd.append('-v')
    cmd.extend(['-p', 'codesigning'])
    if keychain is not None:
        cmd.append(str(keychain))
    result = run(cmd, check=False)
    items = []
    for match in IDENTITY_RE.finditer(result.stdout or ''):
        items.append({
            'hash': match.group(1).upper(),
            'name': match.group(2),
            'status': match.group(3),
        })
    return items


def inspect_app_signature(app_path: Path):
    if not app_path.exists():
        return {'exists': False, 'path': str(app_path)}
    info = run(['/usr/bin/codesign', '-dvvv', str(app_path)], check=False)
    req = run(['/usr/bin/codesign', '-dr', '-', str(app_path)], check=False)
    combined = (info.stderr or '') + '\n' + (info.stdout or '')
    authority = re.findall(r'^Authority=(.+)$', combined, re.M)
    signature_match = re.search(r'^Signature=(.+)$', combined, re.M)
    cdhash_match = re.search(r'^CDHash=(.+)$', combined, re.M)
    designated = (req.stdout or req.stderr or '').strip()
    is_adhoc = signature_match is not None and signature_match.group(1).strip() == 'adhoc'
    return {
        'exists': True,
        'path': str(app_path),
        'isAdhoc': is_adhoc,
        'authority': authority,
        'cdhash': cdhash_match.group(1).strip() if cdhash_match else None,
        'designatedRequirement': designated,
        'pinsCdhash': 'cdhash' in designated.lower(),
    }


def openssl_binary():
    for candidate in ['/opt/homebrew/bin/openssl', '/usr/local/bin/openssl', shutil.which('openssl')]:
        if candidate and Path(candidate).exists():
            return candidate
    raise RuntimeError('未找到 openssl 命令，请先安装 openssl')


def generate_certificate(cert_name: str, days: int, tempdir: Path):
    openssl = openssl_binary()
    key_path = tempdir / 'signing.key'
    cer_path = tempdir / 'signing.cer'
    pem_path = tempdir / 'signing.pem'
    p12_path = tempdir / 'signing.p12'
    cnf_path = tempdir / 'openssl.cnf'

    cnf_path.write_text(
        '\n'.join([
            '[req]',
            'default_bits = 2048',
            'prompt = no',
            'default_md = sha256',
            'distinguished_name = dn',
            'x509_extensions = v3_codesign',
            '',
            '[dn]',
            f'CN = {cert_name}',
            'O = CodexWorkbench Local Dev',
            '',
            '[v3_codesign]',
            'basicConstraints = critical, CA:false',
            'keyUsage = critical, digitalSignature',
            'extendedKeyUsage = critical, codeSigning',
            'subjectKeyIdentifier = hash',
            '',
        ]),
        encoding='utf-8',
    )

    run([
        openssl, 'req', '-x509', '-newkey', 'rsa:2048', '-nodes',
        '-keyout', str(key_path),
        '-out', str(pem_path),
        '-days', str(days),
        '-config', str(cnf_path),
    ])
    run([openssl, 'x509', '-in', str(pem_path), '-outform', 'DER', '-out', str(cer_path)])

    p12_pass = secrets.token_hex(16)
    p12_base = [
        openssl, 'pkcs12', '-export',
        '-inkey', str(key_path),
        '-in', str(pem_path),
        '-out', str(p12_path),
        '-name', cert_name,
        '-passout', f'pass:{p12_pass}',
    ]
    # OpenSSL 3 defaults to AES-256-CBC/PBES2 which macOS security import rejects without -legacy.
    res = run([*p12_base, '-legacy'], check=False)
    if res.returncode != 0:
        run(p12_base)
    return cer_path, p12_path, p12_pass


def verify_signing_roundtrip(identity_hash: str, keychain: Path | None, tempdir: Path):
    sample = tempdir / 'sign-probe'
    shutil.copyfile('/usr/bin/true', sample)
    sample.chmod(0o755)
    sign_cmd = ['/usr/bin/codesign', '--force', '--sign', identity_hash]
    if keychain is not None:
        sign_cmd.extend(['--keychain', str(keychain)])
    sign_cmd.append(str(sample))
    run(sign_cmd)
    req = run(['/usr/bin/codesign', '-dr', '-', str(sample)])
    designated = (req.stdout or req.stderr or '').strip()
    return {
        'ok': True,
        'designatedRequirement': designated,
        'pinsCdhash': 'cdhash' in designated.lower(),
    }


def resolve_status(cert_name: str, keychain: Path | None, app_path: Path):
    valid = find_identities(keychain, valid_only=True)
    all_items = find_identities(keychain, valid_only=False)
    matched_valid = [item for item in valid if item['name'] == cert_name]
    matched_any = [item for item in all_items if item['name'] == cert_name]
    return {
        'certName': cert_name,
        'keychain': str(keychain) if keychain else None,
        'ready': len(matched_valid) > 0,
        'validMatches': matched_valid,
        'allMatches': matched_any,
        'validIdentities': valid,
        'installedApp': inspect_app_signature(app_path),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--name', default=DEFAULT_CERT_NAME, help='证书名称 (CN)')
    parser.add_argument('--days', type=int, default=3650, help='证书有效期天数，默认 10 年')
    parser.add_argument('--keychain', type=Path, default=DEFAULT_KEYCHAIN, help='目标钥匙串路径')
    parser.add_argument('--app', type=Path, default=DEFAULT_APP_PATH, help='检查当前已安装应用签名状态')
    parser.add_argument('--status', action='store_true', help='仅查看签名与证书状态，不做修改')
    parser.add_argument('--skip-trust', action='store_true', help='跳过 add-trusted-cert（仅限无弹窗测试场景）')
    parser.add_argument('--force', action='store_true', help='即使已存在有效证书仍新建一张')
    parser.add_argument('--json', action='store_true', help='输出 JSON 格式结果')
    args = parser.parse_args()

    if sys.platform != 'darwin':
        parser.error('本机代码签名证书配置仅适用于 macOS')

    keychain = args.keychain.expanduser()
    if args.status:
        report = resolve_status(args.name, keychain, args.app)
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            if report['ready']:
                item = report['validMatches'][0]
                print(f'✅ 本机代码签名证书已就绪：{item["name"]} ({item["hash"]})')
            elif report['allMatches']:
                item = report['allMatches'][0]
                print(f'⚠️  已发现证书但尚未被信任：{item["name"]} ({item["hash"]}, {item["status"]})')
                print('   请运行 npm run signing:setup 完成信任设置。')
            else:
                print(f'❌ 尚未配置本机签名证书（{args.name}），当前打包将回退为 ad-hoc 签名；新版无 Team ID 工作台默认使用 mock keychain 避免 Safe Storage 弹窗。')
                print('   请运行 npm run signing:setup 完成一次性配置。')
            app_sig = report['installedApp']
            if app_sig.get('exists'):
                if app_sig.get('isAdhoc'):
                    print(f'ℹ️  当前已安装应用为 ad-hoc 签名（绑定 cdhash）：{app_sig["path"]}')
                else:
                    auth = ', '.join(app_sig.get('authority') or []) or '未知'
                    print(f'✅ 当前已安装应用使用证书签名：{auth}（绑定 cdhash={app_sig.get("pinsCdhash")}）')
        return

    current = resolve_status(args.name, keychain, args.app)
    if current['ready'] and not args.force:
        result = {
            'created': False,
            'reused': True,
            'trusted': True,
            'identity': current['validMatches'][0],
            'keychain': str(keychain),
        }
        if args.json:
            print(json.dumps(result, ensure_ascii=False, indent=2))
        else:
            item = result['identity']
            print(f'✅ 本机签名证书已存在且有效，无需重复创建：{item["name"]} ({item["hash"]})')
        return

    reused_untrusted = bool(current['allMatches']) and not args.force
    with tempfile.TemporaryDirectory(prefix='codex-workbench-signing-') as tmp:
        tempdir = Path(tmp)
        cer_path = tempdir / 'signing.cer'
        if reused_untrusted:
            # Export the existing untrusted cert so we trust it without creating duplicates.
            exported = run([
                '/usr/bin/security', 'find-certificate', '-c', args.name, '-p', str(keychain),
            ])
            pem_path = tempdir / 'existing.pem'
            pem_path.write_text(exported.stdout, encoding='utf-8')
            run([openssl_binary(), 'x509', '-in', str(pem_path), '-outform', 'DER', '-out', str(cer_path)])
        else:
            cer_path, p12_path, p12_pass = generate_certificate(args.name, args.days, tempdir)
            run([
                '/usr/bin/security', 'import', str(p12_path),
                '-k', str(keychain),
                '-P', p12_pass,
                '-T', '/usr/bin/codesign',
                '-T', '/usr/bin/security',
            ])
        if not args.skip_trust:
            if not args.json:
                print('请在弹出的 macOS 系统授权窗口中使用 Touch ID 或密码确认信任该本机代码签名证书（仅需一次）...')
            # Self-signed certs (subject == issuer) require trustRoot; trustAsRoot causes errSecParam on macOS.
            # Omit -k because security import already added the cert + private key to the keychain.
            run([
                '/usr/bin/security', 'add-trusted-cert',
                '-r', 'trustRoot',
                '-p', 'codeSign',
                str(cer_path),
            ], capture=False)

        after = resolve_status(args.name, keychain, args.app)
        matches = after['validMatches'] if not args.skip_trust else after['allMatches']
        if not matches:
            raise RuntimeError(f'证书已导入但未在钥匙串 {keychain} 中找到有效代码签名身份：{args.name}')
        chosen = matches[-1]
        probe = None if args.skip_trust else verify_signing_roundtrip(chosen['hash'], keychain, tempdir)

    result = {
        'created': not reused_untrusted,
        'reused': reused_untrusted,
        'trusted': not args.skip_trust,
        'identity': chosen,
        'keychain': str(keychain),
        'probe': probe,
    }
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f'✅ 本机签名证书已配置完成：{chosen["name"]} ({chosen["hash"]})')
        if probe:
            print(f'   签名校验规则：{probe["designatedRequirement"]}')
            if not probe['pinsCdhash']:
                print('   确认规则已锚定证书指纹（不再绑定 cdhash）。')
                print('   本地无 Apple Team ID 构建自动使用 Chromium mock keychain，避免改包重签后的 Safe Storage 密码弹窗。')
                print('   固定密钥仅提供混淆保护；切换当次旧 Cookie/凭证需重新登录或录入。CODEX_WORKBENCH_KEYCHAIN=system 可切回系统钥匙串。')
                print('   签名证书稳定不等于 Safe Storage partition 稳定；unsigned: 不能保证匹配本地自签名应用。')


if __name__ == '__main__':
    main()
