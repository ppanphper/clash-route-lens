import { parse } from 'yaml';
import type { RoutingConfig, PortOption, ProxyGroup, ProxyNode } from './types';

export function parseConfig(text: string): RoutingConfig {
  const raw = parse(text);
  if (!raw || !Array.isArray(raw.rules)) throw new Error('请载入包含 rules 的完整 Mihomo 配置。');
  return {
    rules: raw.rules,
    'sub-rules': raw['sub-rules'] || {},
    'proxy-groups': (raw['proxy-groups'] || []).map((g: ProxyGroup) => ({
      name: g.name, type: g.type, proxies: g.proxies, use: g.use,
      'include-all': g['include-all'], 'include-all-proxies': g['include-all-proxies'],
      filter: g.filter, 'exclude-filter': g['exclude-filter'],
    })),
    proxies: (raw.proxies || []).map((p: ProxyNode) => ({ name: p.name, type: p.type, 'dialer-proxy': p['dialer-proxy'] })),
    listeners: (raw.listeners || []).map((l: PortOption) => ({ name: l.name, port: Number(l.port), type: l.type, proxy: l.proxy, rule: l.rule })),
    'mixed-port': raw['mixed-port'], port: raw.port, 'socks-port': raw['socks-port'],
    'redir-port': raw['redir-port'], 'tproxy-port': raw['tproxy-port'],
    'rule-providers': raw['rule-providers'] || {}, 'geox-url': raw['geox-url'],
  };
}

export function listPorts(config: RoutingConfig): PortOption[] {
  const ports = new Map<number, PortOption>();
  for (const [field, type] of [['mixed-port', 'mixed'], ['port', 'http'], ['socks-port', 'socks'], ['redir-port', 'redir'], ['tproxy-port', 'tproxy']] as const) {
    const port = Number(config[field]);
    if (port > 0) ports.set(port, { port, name: `DEFAULT-${type.toUpperCase()}`, type, label: `${port} · 默认 ${type} 入口` });
  }
  for (const listener of config.listeners) {
    if (listener.port > 0) ports.set(listener.port, { ...listener, label: `${listener.port} · ${listener.name || listener.type}` });
  }
  return [...ports.values()].sort((a, b) => a.port - b.port);
}
