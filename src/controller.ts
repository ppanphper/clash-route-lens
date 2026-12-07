import type { RoutingConfig, RuntimeProxy } from './types';

export interface LocalState {
  config: RoutingConfig;
  proxies: Record<string, RuntimeProxy>;
  source: { path: string; label: string };
  core: { connected: boolean; mode?: string; message?: string };
  version: string;
}

export async function readLocalState(): Promise<LocalState | null> {
  const response = await fetch('/api/local/state', { cache: 'no-store', credentials: 'same-origin' });
  if (response.status === 404) return null;
  if (!response.headers.get('content-type')?.includes('application/json')) return null;
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || `本机配置返回 HTTP ${response.status}。`);
  return payload;
}

function endpoint(base: string, path: string): URL {
  const url = new URL(base);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) throw new Error('请使用本机控制接口，例如 http://127.0.0.1:9090。');
  return new URL(path, url);
}

export async function readProxies(base: string, secret: string): Promise<Record<string, RuntimeProxy>> {
  const response = await fetch(endpoint(base, '/proxies'), { headers: secret ? { Authorization: `Bearer ${secret}` } : {}, referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`核心返回 HTTP ${response.status}，请检查地址和密钥。`);
  return (await response.json()).proxies;
}

export async function updateUI(base: string, secret: string): Promise<void> {
  const response = await fetch(endpoint(base, '/upgrade/ui'), { method: 'POST', headers: secret ? { Authorization: `Bearer ${secret}` } : {} });
  if (!response.ok) throw new Error(`更新返回 HTTP ${response.status}，请检查 external-ui-url。`);
}

export function connectionFromURL(): { api: string; secret: string; config: string } {
  const values = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.replace(/^#\/?\??/, ''));
  for (const [key, value] of fragment) values.set(key, value);
  const host = values.get('hostname') || values.get('host');
  const port = values.get('port');
  const api = values.get('api') || (host && port ? `http://${host}:${port}` : location.pathname.startsWith('/ui') ? location.origin : '');
  const secret = values.get('secret') || '';
  const config = values.get('config') || '';
  if (secret) { values.delete('secret'); history.replaceState(null, '', location.pathname + (config ? `#config=${encodeURIComponent(config)}` : '')); }
  return { api, secret, config };
}
