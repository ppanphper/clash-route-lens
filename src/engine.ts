import ipaddr from 'ipaddr.js';
import { listPorts } from './config';
import type { RoutingConfig, RequestInput, DataStore, Need, TraceStep, RouteResult, RuntimeProxy, ProxyGroup, SelectionStep, ProxyNode } from './types';

type Decision = { value: boolean | null; need?: Need };
const yes: Decision = { value: true };
const no: Decision = { value: false };
const pending = (kind: Need['kind'], key: string, message: string): Decision => ({ value: null, need: { kind, key, message } });

export function splitRule(value: string): string[] {
  const parts: string[] = [];
  let depth = 0, start = 0;
  for (let i = 0; i < value.length; i++) {
    if (value[i] === '(') depth++;
    if (value[i] === ')') depth--;
    if (value[i] === ',' && depth === 0) { parts.push(value.slice(start, i).trim()); start = i + 1; }
  }
  parts.push(value.slice(start).trim());
  return parts;
}

function unwrap(value: string): string {
  return value.startsWith('(') && value.endsWith(')') ? value.slice(1, -1).trim() : value;
}

function suffix(host: string, value: string): boolean {
  const rule = value.toLowerCase();
  return host === rule || host.endsWith(`.${rule}`);
}

function wildcard(host: string, value: string): boolean {
  if (value === '*') return true;
  if (value.startsWith('+.')) return suffix(host, value.slice(2));
  if (value.startsWith('.')) return host.endsWith(value);
  const pattern = value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^.]*');
  return new RegExp(`^${pattern}$`, 'i').test(host);
}

function inCIDR(ip: string, prefix: string): boolean {
  const address = ipaddr.process(ip);
  const [network, bits] = ipaddr.parseCIDR(prefix);
  return address.kind() === network.kind() && address.match(network, bits);
}

function portMatches(port: number, pattern: string): boolean {
  return pattern.split('/').some(range => {
    const [first, last = first] = range.split('-').map(Number);
    return port >= first && port <= last;
  });
}

export function normalizeRequest(input: RequestInput): RequestInput {
  let host = input.host.trim();
  if (!host) throw new Error('请填写目标域名。');
  if (/^https?:\/\//i.test(host)) host = new URL(host).hostname;
  host = host.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  const literalIP = ipaddr.isValid(host) ? ipaddr.process(host).toString() : undefined;
  if (!literalIP) {
    host = new URL(`https://${host}`).hostname.toLowerCase();
    if (/[\/\s?#]/.test(host)) throw new Error('请填写域名，例如 google.com。');
  }
  if (input.dstIP && !ipaddr.isValid(input.dstIP)) throw new Error('请填写有效的目标 IP。');
  return { ...input, host: literalIP ? '' : host, dstIP: input.dstIP || literalIP, network: input.network.toUpperCase() };
}

function matchCondition(raw: string, req: RequestInput, data: DataStore, providerStack: string[] = []): Decision {
  const fields = splitRule(unwrap(raw));
  const [type, payload = ''] = fields;
  const flag = (name: string) => fields.includes(name);
  const ipMatch = (source: boolean, fn: (ip: string) => Decision): Decision => {
    const ip = source ? req.srcIP : req.dstIP;
    if (!ip) {
      if (!source && flag('no-resolve')) return no;
      return pending('input', source ? 'srcIP' : 'dstIP', source ? '请补充来源 IP，继续判断此规则。' : '此规则需要真实目标 IP；请手动填写后继续。');
    }
    return fn(ip);
  };
  switch (type) {
    case 'MATCH': return yes;
    case 'DOMAIN': return { value: req.host === payload.toLowerCase() };
    case 'DOMAIN-SUFFIX': return { value: suffix(req.host, payload) };
    case 'DOMAIN-KEYWORD': return { value: req.host.includes(payload.toLowerCase()) };
    case 'DOMAIN-WILDCARD': return { value: wildcard(req.host, payload) };
    case 'DOMAIN-REGEX':
      return pending('rule', type, '此配置含正则域名规则，需补充 Go 正则匹配实现。');
    case 'IN-PORT': return { value: portMatches(req.inPort, payload) };
    case 'DST-PORT': return { value: portMatches(req.dstPort, payload) };
    case 'SRC-PORT': return req.srcPort === undefined ? pending('input', 'srcPort', '请补充来源端口。') : { value: portMatches(req.srcPort, payload) };
    case 'NETWORK': return { value: req.network === payload.toUpperCase() };
    case 'IN-NAME': return { value: req.inName === payload };
    case 'IN-TYPE': return req.inType ? { value: payload.split('/').some(v => v.toUpperCase() === req.inType?.toUpperCase()) } : pending('input', 'inType', '请补充入站类型。');
    case 'IN-USER': return req.inUser === undefined ? pending('input', 'inUser', '请补充入站用户名。') : { value: req.inUser === payload };
    case 'UID': return req.uid === undefined ? pending('input', 'uid', '请补充进程 UID。') : { value: req.uid === payload };
    case 'PROCESS-NAME': return req.process === undefined ? pending('input', 'process', '请补充进程名称，以判断此进程规则。') : { value: req.process === payload };
    case 'PROCESS-PATH': return req.processPath === undefined ? pending('input', 'processPath', '请补充进程路径。') : { value: req.processPath === payload };
    case 'IP-CIDR': case 'IP-CIDR6': case 'SRC-IP-CIDR':
      return ipMatch(type.startsWith('SRC-') || flag('src'), ip => ({ value: inCIDR(ip, payload) }));
    case 'IP-ASN': case 'SRC-IP-ASN': {
      const source = type.startsWith('SRC-') || flag('src');
      return ipMatch(source, () => {
        const asn = source ? req.srcASN : req.dstASN;
        return asn ? { value: asn.replace(/^AS/i, '') === payload.replace(/^AS/i, '') } : pending('input', source ? 'srcASN' : 'dstASN', source ? '请补充来源 ASN。' : '请补充目标 ASN。');
      });
    }
    case 'GEOIP': case 'SRC-GEOIP':
      return ipMatch(type.startsWith('SRC-') || flag('src'), ip => {
        const key = payload.toUpperCase();
        if (key === 'LAN') return { value: ['private', 'uniqueLocal', 'unspecified', 'loopback', 'multicast', 'linkLocal'].includes(ipaddr.process(ip).range()) };
        const geo = data.geoip.get(key);
        if (!geo) return pending('data', 'geoip', `请载入 GEOIP 数据，以判断 ${payload}。`);
        const matched = geo.cidrs.some(cidr => inCIDR(ip, cidr));
        return { value: geo.inverse ? !matched : matched };
      });
    case 'GEOSITE': {
      if (!req.host) return no;
      const [category, ...attributes] = payload.toLowerCase().split('@');
      const domains = data.geosite.get(category);
      if (!domains) return pending('data', 'geosite', `请载入 GEOSITE 数据，以判断 ${payload}。`);
      let regexPending = false;
      const matched = domains.some(domain => {
        if (!attributes.every(a => a.startsWith('!') ? !domain.attributes.includes(a.slice(1)) : domain.attributes.includes(a))) return false;
        if (domain.type === 0) return req.host.includes(domain.value);
        if (domain.type === 2) return suffix(req.host, domain.value);
        if (domain.type === 3) return req.host === domain.value;
        if (domain.type === 1) {
          if (/\(\?[=!<]|\\[1-9]|\(\?P|\\[pP]\{|\(\?[a-z-]+\)/.test(domain.value)) { regexPending = true; return false; }
          try { return new RegExp(domain.value).test(req.host); } catch { regexPending = true; return false; }
        }
        return false;
      });
      return matched ? yes : regexPending ? pending('rule', 'GEOSITE-REGEX', `规则集 ${payload} 含需 Go 正则支持的表达式。`) : no;
    }
    case 'RULE-SET': {
      if (providerStack.includes(payload)) return pending('rule', payload, '规则集形成循环引用，请检查配置。');
      const provider = data.providers.get(payload);
      if (!provider) return pending('data', `provider:${payload}`, `请载入规则集 ${payload}。`);
      if (provider.behavior === 'domain') return { value: provider.payload.some(v => wildcard(req.host, v)) };
      if (provider.behavior === 'ipcidr') return ipMatch(flag('src'), ip => ({ value: provider.payload.some(cidr => inCIDR(ip, cidr)) }));
      if (provider.behavior === 'classical') {
        let unknown: Decision | undefined;
        for (const rule of provider.payload) {
          const result = matchCondition(rule, req, data, [...providerStack, payload]);
          if (result.value === true) return yes;
          if (result.value === null) unknown ||= result;
        }
        return unknown || no;
      }
      return pending('rule', payload, `规则集类型 ${provider.behavior} 需要补充匹配支持。`);
    }
    case 'AND': case 'OR': case 'NOT': {
      const conditions = splitRule(unwrap(payload));
      let unknown: Decision | undefined;
      for (const condition of conditions) {
        const result = matchCondition(condition, req, data, providerStack);
        if (type === 'NOT') return result.value === null ? result : { value: !result.value };
        if (type === 'AND' && result.value === false) return no;
        if (type === 'OR' && result.value === true) return yes;
        if (result.value === null) unknown ||= result;
      }
      return unknown || (type === 'AND' ? yes : no);
    }
    default: return pending('rule', type, `规则 ${type} 需要补充对应的离线匹配支持。`);
  }
}

export function groupMembers(config: RoutingConfig, group: ProxyGroup, runtime: Record<string, RuntimeProxy>): string[] {
  const live = runtime[group.name];
  if (live?.all) return live.all;
  let candidates = [...(group.proxies || [])];
  if (group['include-all'] || group['include-all-proxies']) candidates.push(...config.proxies.map(p => p.name));
  candidates = [...new Set(candidates)];
  if (group.filter) candidates = candidates.filter(name => new RegExp(group.filter!).test(name));
  if (group['exclude-filter']) candidates = candidates.filter(name => !new RegExp(group['exclude-filter']!).test(name));
  return candidates;
}

function resolvePolicy(config: RoutingConfig, policy: string, runtime: Record<string, RuntimeProxy>, assumptions: Record<string, string>) {
  const selections: SelectionStep[] = [], hops: ProxyNode[] = [];
  let need: Need | undefined;
  function walk(name: string, stack: string[]): string | undefined {
    if (stack.includes(name)) { need = { kind: 'group', key: name, message: `策略 ${name} 形成循环引用，请检查配置。` }; return; }
    if (['DIRECT', 'REJECT', 'REJECT-DROP'].includes(name)) { hops.push({ name, type: name.toLowerCase() }); return name; }
    if (['PASS', 'PASS-RULE', 'COMPATIBLE'].includes(name)) { need = { kind: 'rule', key: name, message: `策略 ${name} 需要补充对应的规则执行语义。` }; return; }
    const group = config['proxy-groups'].find(g => g.name === name);
    if (group) {
      if (!['select', 'url-test', 'fallback', 'load-balance'].includes(group.type)) {
        need = { kind: 'rule', key: group.type, message: `策略组类型 ${group.type} 需要补充对应的离线选择支持。` }; return;
      }
      const members = groupMembers(config, group, runtime);
      const chosen = assumptions[name] || runtime[name]?.now || (members.length === 1 && !group.use?.length ? members[0] : undefined);
      if (!chosen || (group.type === 'load-balance' && !assumptions[name])) {
        need = { kind: 'group', key: name, message: group.type === 'load-balance' ? `请为 ${name} 指定本次推演的节点；实际负载均衡按连接选择。` : `请读取本机策略选择，或为 ${name} 指定推演选择。` };
        return;
      }
      const source = assumptions[name] ? '推演选择' : runtime[name]?.now ? '本机核心' : '唯一成员';
      selections.push({ group: name, selected: chosen, source });
      return walk(chosen, [...stack, name]);
    }
    const node = config.proxies.find(p => p.name === name);
    if (node) {
      if (node['dialer-proxy']) { walk(node['dialer-proxy'], [...stack, name]); if (need) return; }
      hops.push(node);
      return name;
    }
    const live = runtime[name];
    if (live && !live.all) { hops.push({ name, type: live.type }); return name; }
    need = { kind: 'group', key: name, message: `请补充策略 ${name} 的定义或读取本机核心状态。` };
  }
  const node = walk(policy, []);
  return { node, selections, hops, need };
}

export function simulate(config: RoutingConfig, original: RequestInput, data: DataStore, runtime: Record<string, RuntimeProxy> = {}, assumptions: Record<string, string> = {}): RouteResult {
  const req = normalizeRequest(original);
  const listener = listPorts(config).find(p => p.port === req.inPort);
  if (!listener) throw new Error('请从当前配置选择入口端口。');
  req.inName ||= listener.name;
  const trace: TraceStep[] = [];
  let need: Need | undefined;
  function visit(rules: string[], section: string, stack: string[]): string | undefined {
    for (let i = 0; i < rules.length; i++) {
      const raw = rules[i];
      const [type, payload = '', target = ''] = splitRule(raw);
      const condition = type === 'SUB-RULE' ? payload : raw;
      const result = matchCondition(condition, req, data);
      const step: TraceStep = { section, index: i + 1, rule: raw, state: result.value === true ? 'match' : result.value === false ? 'skip' : 'pending', detail: result.need?.message };
      trace.push(step);
      if (result.value === null) { need = result.need; return; }
      if (!result.value) continue;
      if (type === 'SUB-RULE') {
        if (stack.includes(target) || !config['sub-rules'][target]) { need = { kind: 'rule', key: target, message: `请检查子规则 ${target} 的定义与引用。` }; step.state = 'pending'; return; }
        const policy = visit(config['sub-rules'][target], target, [...stack, target]);
        if (policy || need) return policy;
        step.state = 'return'; step.detail = '子规则结束，继续上级规则。';
        continue;
      }
      const policy = type === 'MATCH' ? payload : target;
      if (policy === 'PASS-RULE') { step.state = 'return'; continue; }
      return policy;
    }
  }
  const initial = listener.rule ? config['sub-rules'][listener.rule] : config.rules;
  const policy = listener.proxy || visit(initial || [], listener.rule || 'rules', listener.rule ? [listener.rule] : []);
  if (listener.proxy) trace.push({ section: listener.name, index: 0, rule: `proxy: ${listener.proxy}`, state: 'match' });
  if (need) return { status: 'pending', trace, need, selections: [], hops: [] };
  const resolved = resolvePolicy(config, policy || 'DIRECT', runtime, assumptions);
  return { status: resolved.need ? 'pending' : 'matched', policy: policy || 'DIRECT', trace, ...resolved };
}

export function createDataStore(config?: RoutingConfig): DataStore {
  const store: DataStore = { geosite: new Map(), geoip: new Map(), providers: new Map() };
  for (const [name, provider] of Object.entries(config?.['rule-providers'] || {})) {
    if (provider.payload) store.providers.set(name, { behavior: provider.behavior, payload: provider.payload });
  }
  return store;
}
