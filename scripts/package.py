from pathlib import Path
from datetime import datetime
import argparse
import zipfile

def add_source(archive, root):
    source_files = ['package.json', 'pnpm-lock.yaml', 'tsconfig.json', 'vite.config.js', 'index.html', 'README.md', 'DESIGN.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'integration.yaml', 'go.mod', 'go.sum']
    for name in source_files:
        archive.write(root / name, Path('source') / name)
    for folder in ['src', 'docs', 'scripts', 'cmd', 'licenses']:
        for path in (root / folder).rglob('*'):
            relative = path.relative_to(root)
            if path.is_file() and '__pycache__' not in path.parts and relative.parts[:3] != ('cmd', 'route-lens', 'ui'):
                archive.write(path, Path('source') / path.relative_to(root))
                if folder == 'licenses':
                    archive.write(path, relative)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Package Route Lens static UI and matching source')
    parser.add_argument('--output', default='outputs')
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[1]
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=True)
    stamp = datetime.now().strftime('%Y-%m-%d_%H-%M-%S')
    target = output / f'route-lens-{stamp}.zip'
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as archive:
        for path in (root / 'dist').rglob('*'):
            if path.is_file():
                archive.write(path, path.relative_to(root / 'dist'))
        for name in ['README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'integration.yaml']:
            archive.write(root / name, name)
        add_source(archive, root)
    print(target)
