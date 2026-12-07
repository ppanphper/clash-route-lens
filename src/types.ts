export interface ProxyNode {
  name: string;
  type: string;
  'dialer-proxy'?: string;
}
export interface ProxyGroup {
  name: string;
  type: string;
  proxies?: string[];
  use?: string[];
  'include-all'?: boolean;
  'include-all-proxies'?: boolean;
  filter?: string;
  'exclude-filter'?: string;
}
export interface Listener {
  name: string;
  port: number;
  type: string;
  proxy?: string;
  rule?: string;
}
export interface RuleProvider {
  type?: string;
  behavior: string;
  format?: string;
  url?: string;
  payload?: string[];
}
export interface RoutingConfig {
  rules: string[];
  'sub-rules': Record<string, string[]>;
  'proxy-groups': ProxyGroup[];
  proxies: ProxyNode[];
  listeners: Listener[];
  'mixed-port'?: number;
  port?: number;
  'socks-port'?: number;
  'redir-port'?: number;
  'tproxy-port'?: number;
  'rule-providers': Record<string, RuleProvider>;
  'geox-url'?: { geosite?: string; geoip?: string };
}
export interface PortOption extends Listener {
  label: string;
}
export interface RequestInput {
  host: string;
  inPort: number;
  dstPort: number;
  network: string;
  dstIP?: string;
  srcIP?: string;
  srcPort?: number;
  process?: string;
  processPath?: string;
  inName?: string;
  inType?: string;
  inUser?: string;
  uid?: string;
  dstASN?: string;
  srcASN?: string;
}
export interface RuntimeProxy {
  type: string;
  now?: string;
  all?: string[];
}
export interface GeoDomain {
  type: number;
  value: string;
  attributes: string[];
}
export interface DataStore {
  geosite: Map<string, GeoDomain[]>;
  geoip: Map<string, { cidrs: string[]; inverse: boolean }>;
  providers: Map<string, { behavior: string; payload: string[] }>;
}
export type Need = { kind: 'input' | 'data' | 'group' | 'rule'; key: string; message: string };
export interface TraceStep {
  section: string;
  index: number;
  rule: string;
  state: 'match' | 'skip' | 'pending' | 'return';
  detail?: string;
}
export interface SelectionStep {
  group: string;
  selected: string;
  source: string;
}
export interface RouteResult {
  status: 'matched' | 'pending';
  policy?: string;
  node?: string;
  hops: ProxyNode[];
  selections: SelectionStep[];
  trace: TraceStep[];
  need?: Need;
}
