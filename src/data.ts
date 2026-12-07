import ipaddr from 'ipaddr.js';
import { parse } from 'yaml';
import type { DataStore, GeoDomain, RoutingConfig } from './types';

class Reader {
  position = 0;
  constructor(readonly bytes: Uint8Array) {}
  uint(): number {
    let value = 0, shift = 0, byte: number;
    do { byte = this.bytes[this.position++]; value += (byte & 127) * 2 ** shift; shift += 7; } while (byte & 128);
    return value;
  }
  block(): Uint8Array { const size = this.uint(); const start = this.position; this.position += size; return this.bytes.subarray(start, this.position); }
  skip(wire: number): void {
    if (wire === 0) this.uint();
    else if (wire === 1) this.position += 8;
    else if (wire === 2) this.block();
    else if (wire === 5) this.position += 4;
    else throw new Error('请使用标准 GeoSite / GeoIP 数据文件。');
  }
  fields(fn: (number: number, wire: number, reader: Reader) => boolean): void {
    while (this.position < this.bytes.length) {
      const tag = this.uint(), number = Math.floor(tag / 8), wire = tag & 7;
      if (!fn(number, wire, this)) this.skip(wire);
    }
  }
}
const decoder = new TextDecoder();

function parseDomain(bytes: Uint8Array): GeoDomain {
  const domain: GeoDomain = { type: 0, value: '', attributes: [] };
  new Reader(bytes).fields((field, _wire, r) => {
    if (field === 1) { domain.type = r.uint(); return true; }
    if (field === 2) { domain.value = decoder.decode(r.block()).toLowerCase(); return true; }
    if (field === 3) {
      new Reader(r.block()).fields((attribute, _w, a) => {
        if (attribute === 1) { domain.attributes.push(decoder.decode(a.block()).toLowerCase()); return true; }
        return false;
      });
      return true;
    }
    return false;
  });
  return domain;
}

function parseSites(bytes: Uint8Array, data: DataStore): void {
  new Reader(bytes).fields((field, _wire, root) => {
    if (field !== 1) return false;
    let name = ''; const domains: GeoDomain[] = [];
    new Reader(root.block()).fields((entry, _w, r) => {
      if (entry === 1) { name = decoder.decode(r.block()).toLowerCase(); return true; }
      if (entry === 2) { domains.push(parseDomain(r.block())); return true; }
      return false;
    });
    data.geosite.set(name, domains);
    return true;
  });
}

function parseIPs(bytes: Uint8Array, data: DataStore): void {
  new Reader(bytes).fields((field, _wire, root) => {
    if (field !== 1) return false;
    let name = '', inverse = false; const cidrs: string[] = [];
    new Reader(root.block()).fields((entry, _w, r) => {
      if (entry === 1) { name = decoder.decode(r.block()).toUpperCase(); return true; }
      if (entry === 3) { inverse = r.uint() === 1; return true; }
      if (entry === 2) {
        let address = new Uint8Array(), prefix = 0;
        new Reader(r.block()).fields((f, _c, c) => {
          if (f === 1) { address = new Uint8Array(c.block()); return true; }
          if (f === 2) { prefix = c.uint(); return true; }
          return false;
        });
        cidrs.push(`${ipaddr.fromByteArray([...address]).toString()}/${prefix}`);
        return true;
      }
      return false;
    });
    data.geoip.set(name, { cidrs, inverse });
    return true;
  });
}

export function dataURL(config: RoutingConfig, key: string): string {
  if (key === 'geosite') return config['geox-url']?.geosite || 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geosite.dat';
  if (key === 'geoip') return config['geox-url']?.geoip || 'https://github.com/MetaCubeX/meta-rules-dat/releases/download/latest/geoip.dat';
  const name = key.slice('provider:'.length);
  const provider = config['rule-providers'][name];
  if (!provider?.url) throw new Error(`请导入规则集 ${name} 的本地文件。`);
  return provider.url;
}

export function consumeData(config: RoutingConfig, key: string, bytes: ArrayBuffer, data: DataStore): void {
  if (key === 'geosite') return parseSites(new Uint8Array(bytes), data);
  if (key === 'geoip') return parseIPs(new Uint8Array(bytes), data);
  const name = key.slice('provider:'.length), provider = config['rule-providers'][name];
  if (!provider) throw new Error(`请检查规则集 ${name} 的定义。`);
  if (provider.format === 'mrs') throw new Error('此版本读取 YAML / text 规则集，请导入相应格式或提供等价配置。');
  const text = decoder.decode(bytes);
  const payload = provider.format === 'text' ? text.split(/\r?\n/).map(v => v.trim()).filter(v => v && !v.startsWith('#')) : parse(text)?.payload;
  if (!Array.isArray(payload)) throw new Error('请使用带 payload 数组的规则文件。');
  data.providers.set(name, { behavior: provider.behavior, payload: payload.map(String) });
}

export async function fetchText(url: string): Promise<string> {
  const response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`配置源返回 HTTP ${response.status}，请检查订阅地址。`);
  return response.text();
}

export async function loadData(config: RoutingConfig, key: string, data: DataStore): Promise<void> {
  const response = await fetch(dataURL(config, key), { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`规则源返回 HTTP ${response.status}。`);
  consumeData(config, key, await response.arrayBuffer(), data);
}
