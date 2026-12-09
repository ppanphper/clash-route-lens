import './style.css';
import { parseConfig, listPorts } from './config';
import { simulate, createDataStore, groupMembers } from './engine';
import { fetchText, loadData, consumeData } from './data';
import { connectionFromURL, readLocalState, readProxies, updateUI } from './controller';
import { version, latestVersion, isNewerVersion } from './updater';
import type { RoutingConfig, RuntimeProxy, RouteResult, RequestInput } from './types';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <a class="skip-link" href="#main-content">跳到查询内容</a>
  <header class="site-header">
    <div class="brand"><svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden="true"><path d="M6 6v11a5 5 0 0 0 5 5h11M6 12h11a5 5 0 0 0 5-5V6" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="6" r="3" fill="currentColor"/><circle cx="22" cy="6" r="3" fill="currentColor"/><circle cx="22" cy="22" r="3" fill="currentColor"/></svg><span>Route Lens</span><span class="brand-caption">选路查询</span></div>
    <span class="local-state"><span aria-hidden="true"></span>本地推演</span>
  </header>
  <main id="main-content" tabindex="-1">
    <div class="page-intro"><p class="eyebrow">MIHOMO ROUTING</p><h1>看清每一次选路</h1><p>选择入口，输入域名，展开规则到节点的完整路径。</p></div>
    <details id="source-panel" class="source-panel" open>
      <summary><span>配置来源</span><span id="source-summary">正在读取本机配置…</span></summary>
      <div class="source-content">
        <div id="local-source">
          <p id="local-source-path" class="field-note"></p>
          <p class="field-note">跟随 Clash Verge 最终配置。页面每 5 秒同步，查询前即时读取。</p>
          <button id="refresh-local" type="button">刷新本机配置</button>
        </div>
        <div id="manual-source" hidden>
          <p><a href="http://127.0.0.1:17891/">打开本机自动模式</a> · <a href="https://github.com/ppanphper/clash-route-lens/releases/latest" target="_blank" rel="noreferrer">获取本机组件</a></p>
        <form id="source-form" aria-label="订阅配置" action="#" method="post">
          <label for="source-url">订阅地址</label>
          <div class="inline-form"><input id="source-url" name="source-url" type="url" placeholder="https://…" spellcheck="false" autocapitalize="none" autocomplete="off" required><button type="submit" id="load-source">读取订阅</button></div>
          <p class="field-note">使用 Sub-Store 生成的完整 Mihomo 配置。地址保存在本机浏览器，打开页面时重新读取。</p>
        </form>
        <div class="file-row"><label for="config-file">或选择本机配置文件</label><input id="config-file" type="file" accept=".yaml,.yml,.json,text/yaml,application/json"></div>
        </div>
        <p id="source-message" class="message" role="status"></p>
      </div>
    </details>
    <section class="query-section" aria-labelledby="query-title">
      <div class="section-title"><h2 id="query-title">查询选路</h2><span id="config-stats"></span></div>
      <form id="query-form" action="#" method="post" aria-labelledby="query-title">
        <div class="query-grid">
          <div><label for="domain">目标域名</label><input id="domain" name="domain" placeholder="google.com" autocomplete="off" autocapitalize="none" spellcheck="false" required></div>
          <div><label for="in-port">入口端口</label><select id="in-port" name="in-port" required><option value="">先载入配置</option></select></div>
          <button id="query-button" class="primary" type="submit">查看路径 <span aria-hidden="true">↗</span></button>
        </div>
        <details class="advanced"><summary>连接参数</summary><div class="advanced-grid">
          <div><label for="dst-port">目标端口</label><input id="dst-port" name="dst-port" type="number" min="1" max="65535" value="443" required></div>
          <div><label for="network">协议</label><input id="network" name="network" value="TCP" readonly></div>
          <div><label for="dst-ip">目标 IP（按需）</label><input id="dst-ip" name="dst-ip" placeholder="例如 1.1.1.1" spellcheck="false" autocapitalize="none"></div>
          <div><label for="process">进程名称（按需）</label><input id="process" name="process" placeholder="例如 chrome" spellcheck="false"></div>
          <div><label for="src-ip">来源 IP（按需）</label><input id="src-ip" name="src-ip" spellcheck="false"></div>
          <div><label for="src-port">来源端口（按需）</label><input id="src-port" name="src-port" type="number" min="1" max="65535"></div>
          <div><label for="process-path">进程路径（按需）</label><input id="process-path" name="process-path" spellcheck="false"></div>
          <div><label for="in-type">入站类型</label><select id="in-type" name="in-type"><option>HTTPS</option><option>HTTP</option><option>SOCKS5</option><option>TUN</option><option>REDIR</option><option>TPROXY</option></select></div>
          <div><label for="in-user">入站用户名（按需）</label><input id="in-user" name="in-user" autocomplete="off"></div>
          <div><label for="uid">进程 UID（按需）</label><input id="uid" name="uid" inputmode="numeric"></div>
          <div><label for="dst-asn">目标 ASN（按需）</label><input id="dst-asn" name="dst-asn" inputmode="numeric"></div>
          <div><label for="src-asn">来源 ASN（按需）</label><input id="src-asn" name="src-asn" inputmode="numeric"></div>
        </div></details>
        <p id="query-message" class="message" role="status"></p>
      </form>
    </section>
    <section id="result" aria-label="选路结果" aria-live="polite"><div class="empty-state"><span class="route-glyph" aria-hidden="true">↳</span><h2>路径从这里展开</h2><p>查询仅计算配置规则，目标域名作为匹配数据使用。</p></div></section>
    <details class="controller-panel"><summary><span>本机核心与推演选择</span><span id="controller-summary">按需连接</span></summary><div class="source-content">
      <form id="controller-form" action="#" method="post" aria-label="本机核心连接"><div class="controller-grid"><div><label for="api-url">本机控制接口</label><input id="api-url" name="api-url" type="url" placeholder="http://127.0.0.1:9090" required spellcheck="false" autocomplete="off"></div><div><label for="api-secret">控制密钥</label><input id="api-secret" name="api-secret" type="password" autocomplete="off"></div><button type="submit">读取当前选择</button></div></form>
      <p id="controller-note" class="field-note">从 Clash Verge 的 Web UI 入口打开时，可自动带入连接信息。查询时只读取策略组。</p>
      <p id="controller-message" class="message" role="status"></p>
      <div id="assumption-list" class="assumption-list"></div>
      <div id="tool-update" class="tool-update"><button id="update-tool" type="button" class="quiet">检查更新</button><span>打开页面时自动检查版本。</span></div>
    </div></details>
    <footer><span>Route Lens <span class="version">${version}</span><span id="update-message" role="status"></span></span><span>依据已载入配置推演 · 实际网络出口另行验证</span></footer>
  </main>`;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const value = (id: string) => $(id) instanceof HTMLInputElement || $(id) instanceof HTMLSelectElement ? ($(id) as HTMLInputElement).value : '';
const text = (tag: string, content: string, className = ''): HTMLElement => {
  const node = document.createElement(tag); node.textContent = content; node.className = className; return node;
};
function message(id: string, content: string, error = false) { const el = $(id); el.textContent = content; el.classList.toggle('error', error); }
function errorMessage(error: unknown): string { return error instanceof TypeError ? '读取失败。请检查地址与浏览器跨域权限，也可使用本机文件。' : error instanceof Error ? error.message : String(error); }

let config: RoutingConfig | undefined;
let data = createDataStore();
let runtime: Record<string, RuntimeProxy> = {};
let connected = false;
let assumptions: Record<string, string> = {};
let lastResult: RouteResult | undefined;
let localMode = true;
let localConfig = '';
let localRuntime = '';
let syncing: Promise<void> | undefined;
let updateChecked = false;

function hostedByCore(): boolean {
  return location.pathname.startsWith('/ui/route-lens/') && new URL(value('api-url')).origin === location.origin;
}

function installConfig(raw: string, label: string) {
  config = parseConfig(raw); data = createDataStore(config); assumptions = {}; lastResult = undefined;
  const ports = listPorts(config);
  const select = $<HTMLSelectElement>('in-port');
  const previous = select.value;
  select.replaceChildren();
  for (const port of ports) {
    const ownRules = config['sub-rules'][`__substore_port_${port.port}`];
    const final = ownRules?.slice().reverse().find(r => r.startsWith('MATCH,'))?.slice(6);
    const option = new Option(final ? `${port.port} · ${final}` : port.label, String(port.port));
    select.add(option);
  }
  if (ports.some(p => String(p.port) === previous)) select.value = previous;
  if (!ports.length) select.add(new Option('配置中尚无代理入口', ''));
  $('source-summary').textContent = label;
  $('config-stats').textContent = `${ports.length} 个入口 · ${config.rules.length} 条主规则`;
  $<HTMLDetailsElement>('source-panel').open = false;
  message('source-message', '配置已载入，查询在本机执行。');
  renderAssumptions();
  $('result').replaceChildren(text('div', '配置已载入。选择入口，开始查询。', 'empty-state compact'));
}

async function loadSubscription() {
  const button = $<HTMLButtonElement>('load-source');
  button.disabled = true; message('source-message', '正在读取配置…');
  try {
    const source = value('source-url').trim();
    installConfig(await fetchText(source), '订阅配置 · 刚刚更新');
    localStorage.setItem('route-lens-source', source);
  } catch (error) { message('source-message', errorMessage(error), true); $<HTMLDetailsElement>('source-panel').open = true; }
  finally { button.disabled = false; }
}

$('source-form').addEventListener('submit', e => { e.preventDefault(); void loadSubscription(); });
$('config-file').addEventListener('change', async () => {
  const file = $<HTMLInputElement>('config-file').files?.[0];
  if (!file) return;
  try { installConfig(await file.text(), file.name); localStorage.removeItem('route-lens-source'); }
  catch (error) { message('source-message', errorMessage(error), true); }
});

function requestInput(): RequestInput {
  const optional = (id: string) => value(id).trim() || undefined;
  return {
    host: value('domain'), inPort: Number(value('in-port')), dstPort: Number(value('dst-port')), network: value('network'),
    dstIP: optional('dst-ip'), process: optional('process'), srcIP: optional('src-ip'), srcPort: optional('src-port') ? Number(value('src-port')) : undefined,
    processPath: optional('process-path'), inType: value('in-type'), inUser: optional('in-user'), uid: optional('uid'),
    dstASN: optional('dst-asn'), srcASN: optional('src-asn'),
  };
}

async function runQuery() {
  const button = $<HTMLButtonElement>('query-button'); button.disabled = true;
  message('query-message', '');
  try {
    if (localMode) await syncLocal(false);
    if (!config) { message('query-message', '请先载入完整配置。', true); $<HTMLDetailsElement>('source-panel').open = true; return; }
    if (connected && !localMode) {
      try { runtime = await readProxies(value('api-url'), value('api-secret')); renderAssumptions(); }
      catch (error) { runtime = {}; connected = false; renderAssumptions(); message('controller-message', errorMessage(error), true); $('controller-summary').textContent = '核心连接待确认'; }
    }
    await calculateResult();
  } catch (error) { message('query-message', errorMessage(error), true); }
  finally { button.disabled = false; }
}
$('query-form').addEventListener('submit', e => { e.preventDefault(); void runQuery(); });

async function calculateResult() {
  if (!config) return;
  const attempted = new Set<string>();
  lastResult = simulate(config, requestInput(), data, runtime, assumptions);
  while (localMode && lastResult.need?.kind === 'data' && !attempted.has(lastResult.need.key)) {
    const key = lastResult.need.key;
    attempted.add(key);
    try { await loadData(config, key, data); }
    catch (error) { message('query-message', errorMessage(error), true); break; }
    lastResult = simulate(config, requestInput(), data, runtime, assumptions);
  }
  renderResult(lastResult);
}

function setLocalMode(enabled: boolean) {
  localMode = enabled;
  $('local-source').hidden = !enabled;
  $('manual-source').hidden = enabled;
  $('controller-form').hidden = enabled;
  $('tool-update').hidden = enabled || !hostedByCore();
  $('controller-note').textContent = enabled
    ? '配置和策略选择通过本机组件自动读取。下面的推演选择只作用于页面计算。'
    : '从 Clash Verge 的 Web UI 入口打开时，可自动带入连接信息。查询时只读取策略组。';
}

async function syncLocal(recalculate = true): Promise<void> {
  if (syncing) return syncing;
  syncing = (async () => {
    const state = await readLocalState();
    if (!state) {
      setLocalMode(false);
      $('source-summary').textContent = '手动载入配置';
      return;
    }
    setLocalMode(true);
    if (isNewerVersion(state.version, version)) {
      message('update-message', ` · 已更新至 ${state.version}，正在刷新…`);
      await fetch(location.href, { cache: 'reload', credentials: 'same-origin' });
      location.reload();
      return;
    }
    const raw = JSON.stringify(state.config);
    const choices = JSON.stringify(state.proxies);
    const hadResult = Boolean(lastResult);
    const changed = raw !== localConfig || choices !== localRuntime;
    runtime = state.proxies;
    connected = state.core.connected;
    if (raw !== localConfig) { installConfig(raw, state.source.label); localConfig = raw; }
    if (choices !== localRuntime) { renderAssumptions(); localRuntime = choices; }
    $('local-source-path').textContent = state.source.path;
    $('source-summary').textContent = `${state.source.label} · 自动同步`;
    $('controller-summary').textContent = connected ? '已同步本机核心' : '核心连接待确认';
    message('source-message', '本机配置已同步。');
    message('controller-message', connected ? '当前选择已同步。' : state.core.message || '请保持 Clash Verge 运行。', !connected);
    if (recalculate && changed && hadResult) await calculateResult();
  })();
  try { await syncing; }
  catch (error) {
    runtime = {}; localRuntime = ''; connected = false;
    renderAssumptions();
    lastResult = undefined;
    $('result').replaceChildren(text('div', '本机配置同步完成后继续查询。', 'empty-state compact'));
    $('source-summary').textContent = '本机同步待完成';
    message('source-message', errorMessage(error), true);
    $<HTMLDetailsElement>('source-panel').open = true;
    throw error;
  } finally { syncing = undefined; }
}

$('refresh-local').addEventListener('click', () => { void syncLocal().catch(() => {}); });
document.addEventListener('visibilitychange', () => {
  if (localMode && document.visibilityState === 'visible' && !$<HTMLButtonElement>('query-button').disabled) void syncLocal().catch(() => {});
});

async function pollLocal() {
  if (localMode && document.visibilityState === 'visible' && !$<HTMLButtonElement>('query-button').disabled) await syncLocal().catch(() => {});
  if (localMode) window.setTimeout(() => { void pollLocal(); }, 5000);
}

function renderAssumptions() {
  const list = $('assumption-list'); list.replaceChildren();
  if (!config) return;
  list.append(text('h3', '推演选择'), text('p', '这里的选择只用于查询计算。', 'field-note'));
  const grid = text('div', '', 'assumption-grid');
  for (const group of config['proxy-groups']) {
    const members = groupMembers(config, group, runtime);
    if (members.length < 2 && !group.use?.length) continue;
    const wrap = text('div', ''); const select = document.createElement('select');
    const id = `choice-${config['proxy-groups'].indexOf(group)}`;
    select.id = id;
    const label = text('label', group.name) as HTMLLabelElement; label.htmlFor = id;
    select.add(new Option(runtime[group.name]?.now ? `核心选择：${runtime[group.name].now}` : '读取核心，或选择一个成员', ''));
    for (const name of members) select.add(new Option(name, name));
    select.value = assumptions[group.name] || '';
    select.addEventListener('change', () => { if (select.value) assumptions[group.name] = select.value; else delete assumptions[group.name]; message('controller-message', '推演选择已更新，点击“查看路径”使用。'); });
    wrap.append(label, select); grid.append(wrap);
  }
  list.append(grid);
}

function renderResult(result: RouteResult) {
  const root = $('result'); root.replaceChildren();
  const card = text('div', '', `result-card ${result.status}`);
  const head = text('div', '', 'result-heading');
  head.append(text('p', result.status === 'matched' ? '出口节点' : '继续推演', 'eyebrow'));
  head.append(text('h2', result.node || result.need?.message || '需要补充信息'));
  if (result.policy) head.append(text('p', `命中策略：${result.policy}`, 'muted'));
  card.append(head);
  if (result.hops.length) {
    const path = text('div', '', 'connection-path');
    path.append(text('span', `入口 ${value('in-port')}`, 'path-entry'));
    for (const [index, node] of result.hops.entries()) {
      path.append(text('span', '→', 'path-arrow'));
      const item = text('div', '', 'path-node');
      item.append(text('strong', node.name), text('span', `${index === result.hops.length - 1 ? '出口' : '前置'} · ${node.type}`));
      path.append(item);
    }
    card.append(path);
  }
  if (result.need?.kind === 'group') {
    const button = text('button', '指定推演选择', 'primary') as HTMLButtonElement;
    button.type = 'button'; button.addEventListener('click', () => {
      renderAssumptions();
      const panel = document.querySelector<HTMLDetailsElement>('.controller-panel')!; panel.open = true;
      const index = config!['proxy-groups'].findIndex(g => g.name === result.need!.key);
      const field = $<HTMLSelectElement>(`choice-${index}`); field?.focus();
    }); card.append(button);
  }
  if (result.need?.kind === 'data') {
    const actions = text('div', '', 'data-actions');
    const button = text('button', '载入所需规则数据', 'primary') as HTMLButtonElement; button.type = 'button';
    const input = document.createElement('input'); input.type = 'file'; input.id = 'rule-data-file';
    const label = text('label', '或选择规则数据文件') as HTMLLabelElement; label.htmlFor = input.id;
    const status = text('p', '', 'message'); status.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      button.disabled = true; status.textContent = '正在读取配置中指定的规则数据…';
      try { await loadData(config!, result.need!.key, data); await runQuery(); }
      catch (error) { status.textContent = errorMessage(error); status.classList.add('error'); }
      finally { button.disabled = false; }
    });
    input.addEventListener('change', async () => {
      const file = input.files?.[0]; if (!file) return;
      try { consumeData(config!, result.need!.key, await file.arrayBuffer(), data); await runQuery(); }
      catch (error) { status.textContent = errorMessage(error); status.classList.add('error'); }
    });
    actions.append(button, label, input, status); card.append(actions);
  }
  if (result.need?.kind === 'input') {
    const button = text('button', '补充连接参数', 'quiet') as HTMLButtonElement; button.type = 'button';
    button.addEventListener('click', () => {
      document.querySelector<HTMLDetailsElement>('.advanced')!.open = true;
      const fields: Record<string, string> = { dstIP: 'dst-ip', srcIP: 'src-ip', srcPort: 'src-port', process: 'process', processPath: 'process-path', inType: 'in-type', inUser: 'in-user', uid: 'uid', dstASN: 'dst-asn', srcASN: 'src-asn' };
      $(fields[result.need!.key] || 'dst-ip').focus();
    }); card.append(button);
  }
  const list = document.createElement('ol'); list.className = 'trace';
  for (const step of result.trace.filter(t => t.state !== 'skip')) {
    const item = text('li', '', `trace-item ${step.state}`);
    item.append(text('span', `${step.section} · 第 ${step.index} 条`, 'trace-label'), text('code', step.rule));
    if (step.detail) item.append(text('p', step.detail, 'field-note'));
    list.append(item);
  }
  for (const selection of result.selections) {
    const item = text('li', '', 'trace-item selection');
    item.append(text('span', selection.source, 'trace-label'), text('strong', selection.group), text('p', `→ ${selection.selected}`)); list.append(item);
  }
  card.append(list);
  const details = document.createElement('details'); details.className = 'all-rules';
  details.append(text('summary', `已检查 ${result.trace.length} 条规则`));
  const rows = text('div', '', 'rule-list');
  for (const step of result.trace) {
    const row = text('div', '', 'rule-row');
    const states = { match: '命中', skip: '跳过', pending: '待补充', return: '继续' };
    row.append(text('span', `${step.section}:${step.index}`, 'rule-position'), text('code', step.rule), text('span', states[step.state], `rule-state ${step.state}`)); rows.append(row);
  }
  details.append(rows); card.append(details); root.append(card);
}

async function connectCore() {
  message('controller-message', '正在读取本机策略组…');
  try {
    runtime = await readProxies(value('api-url'), value('api-secret')); connected = true;
    sessionStorage.setItem('route-lens-core', JSON.stringify({ api: value('api-url'), secret: value('api-secret') }));
    $('controller-summary').textContent = '已连接本机核心'; message('controller-message', '当前选择已读取。查询时同步读取最新选择。');
    renderAssumptions();
    if (!updateChecked && hostedByCore()) {
      updateChecked = true;
      void checkForUpdate();
    }
  } catch (error) { connected = false; runtime = {}; renderAssumptions(); $('controller-summary').textContent = '核心连接待确认'; message('controller-message', errorMessage(error), true); }
}
$('controller-form').addEventListener('submit', e => { e.preventDefault(); void connectCore(); });
async function checkForUpdate() {
  const button = $<HTMLButtonElement>('update-tool');
  if (button.disabled) return;
  button.disabled = true;
  message('update-message', ' · 正在检查更新…');
  try {
    const latest = await latestVersion();
    if (!isNewerVersion(latest, version)) {
      message('update-message', ' · 已是最新版本');
      return;
    }
    message('update-message', ` · 正在更新至 ${latest}…`);
    await updateUI(value('api-url'), value('api-secret'));
    message('update-message', ' · 更新完成，正在刷新…');
    await fetch(location.href, { cache: 'reload', credentials: 'same-origin' });
    location.reload();
  } catch (error) {
    message('update-message', ` · 更新待完成：${error instanceof Error ? error.message : String(error)}`, true);
  }
  finally { button.disabled = false; }
}
$('update-tool').addEventListener('click', () => { void checkForUpdate(); });

const initialURL = connectionFromURL();
const storedConnection = JSON.parse(sessionStorage.getItem('route-lens-core') || '{}');
const initial = { ...initialURL, api: initialURL.api || storedConnection.api || '', secret: initialURL.secret || storedConnection.secret || '' };
$<HTMLInputElement>('api-url').value = initial.api;
$<HTMLInputElement>('api-secret').value = initial.secret;
$<HTMLInputElement>('source-url').value = initial.config || localStorage.getItem('route-lens-source') || '';
async function initialize() {
  setLocalMode(true);
  await syncLocal(false).catch(() => {});
  if (localMode) window.setTimeout(() => { void pollLocal(); }, 5000);
  else {
    if (initial.api) void connectCore();
    if (value('source-url')) void loadSubscription();
  }
}
void initialize();
