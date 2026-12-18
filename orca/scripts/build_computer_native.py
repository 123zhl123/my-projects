#!/usr/bin/env python3
"""Compile the pinned helper's two targets when this CLT's SwiftPM manifest ABI is broken."""
import pathlib
import re
import subprocess
import sys

root = pathlib.Path(__file__).resolve().parents[1]
package = root / 'orca/native/computer-use-macos'
args = sys.argv[1:]
triple = args[args.index('--triple') + 1]
if triple not in ('arm64-apple-macosx', 'x86_64-apple-macosx'):
    raise ValueError('不支持的构建目标。')
manifest = (package / 'Package.swift').read_text()
minimum = re.search(r'\.macOS\("([\d.]+)"\)', manifest).group(1)
directory = package / '.build' / triple / 'release'
directory.mkdir(parents=True, exist_ok=True)
common = ['-O', '-swift-version', '6', '-target', triple + minimum,
          '-module-cache-path', str(directory / 'module-cache')]
core = sorted((package / 'Sources/OrcaComputerUseMacOSCore').glob('*.swift'))
main = sorted((package / 'Sources/OrcaComputerUseMacOS').glob('*.swift'))
gemini = sorted((package / 'Sources/OrcaGeminiTaskMacOS').glob('*.swift'))
subprocess.run(['swiftc', *common, '-parse-as-library', '-emit-module', '-emit-library', '-static',
                '-module-name', 'OrcaComputerUseMacOSCore',
                '-emit-module-path', str(directory / 'OrcaComputerUseMacOSCore.swiftmodule'),
                *map(str, core), '-o', str(directory / 'libOrcaComputerUseMacOSCore.a')], check=True)
subprocess.run(['swiftc', *common, '-module-name', 'OrcaComputerUseMacOS',
                '-I', str(directory), '-L', str(directory), '-lOrcaComputerUseMacOSCore',
                *map(str, main), '-o', str(directory / 'orca-computer-use-macos')], check=True)
if gemini:
    subprocess.run(['swiftc', *common, '-module-name', 'OrcaGeminiTaskMacOS',
                    *map(str, gemini), '-o', str(directory / 'orca-gemini-task-macos')], check=True)
print(f'Built upstream Swift targets ({len(core) + len(main) + len(gemini)} source files) for {triple}.')
