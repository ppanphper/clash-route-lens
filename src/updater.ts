import { version } from '../package.json';

export { version };

export async function latestVersion(): Promise<string> {
  const response = await fetch('https://api.github.com/repos/ppanphper/clash-route-lens/releases/latest', {
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    priority: 'low',
  });
  if (!response.ok) throw new Error(`版本检查返回 HTTP ${response.status}。`);
  const release: { tag_name: string } = await response.json();
  return release.tag_name.replace(/^v/, '');
}

export function isNewerVersion(candidate: string, installed: string): boolean {
  const next = candidate.split('.').map(Number);
  const current = installed.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (next[i] !== current[i]) return next[i] > current[i];
  }
  return false;
}
