from pathlib import Path
from datetime import datetime
import argparse
import json
import os
import platform
import shutil
import subprocess
import sys
import zipfile

sys.dont_write_bytecode = True
from package import add_source

parser = argparse.ArgumentParser(description='Build the local Route Lens reader with its embedded page')
parser.add_argument('--output', default='outputs')
parser.add_argument('--target', action='append', help='Go target, for example darwin-arm64 or windows-amd64')
args = parser.parse_args()
root = Path(__file__).resolve().parents[1]
default_os = {'Darwin': 'darwin', 'Windows': 'windows', 'Linux': 'linux'}[platform.system()]
default_arch = {'arm64': 'arm64', 'aarch64': 'arm64', 'x86_64': 'amd64', 'AMD64': 'amd64'}[platform.machine()]
targets = args.target or [f'{default_os}-{default_arch}']
version = json.loads((root / 'package.json').read_text())['version']
stamp = datetime.now().strftime('%Y-%m-%d_%H-%M-%S')
output = Path(args.output).resolve() / f'route-lens-native-{stamp}'
output.mkdir(parents=True, exist_ok=True)
subprocess.run(['pnpm', 'build'], cwd=root, check=True)
ui = root / 'cmd' / 'route-lens' / 'ui'
if ui.exists():
    shutil.rmtree(ui)
shutil.copytree(root / 'dist', ui)

for target in targets:
    target_os, target_arch = target.split('-')
    stage = root / 'work' / 'native' / target
    stage.mkdir(parents=True, exist_ok=True)
    binary = stage / ('route-lens.exe' if target_os == 'windows' else 'route-lens')
    env = {**os.environ, 'GOOS': target_os, 'GOARCH': target_arch, 'CGO_ENABLED': '0'}
    subprocess.run(['go', 'build', '-trimpath', '-ldflags', f'-s -w -X main.version={version}', '-o', str(binary), './cmd/route-lens'], cwd=root, env=env, check=True)
    label_os = 'macos' if target_os == 'darwin' else target_os
    archive_path = output / f'route-lens-{label_os}-{target_arch}.zip'
    with zipfile.ZipFile(archive_path, 'w', zipfile.ZIP_DEFLATED) as archive:
        archive.write(binary, binary.name)
        if target_os == 'darwin':
            launcher = stage / '启动 Route Lens.command'
            launcher.write_text('#!/bin/sh\ncd "$(dirname "$0")"\nexec ./route-lens "$@"\n')
            launcher.chmod(0o755)
            archive.write(launcher, launcher.name)
        for name in ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']:
            archive.write(root / name, name)
        add_source(archive, root)
    print(archive_path, flush=True)
