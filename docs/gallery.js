const $ = selector => document.querySelector(selector);
const num = n => n.toLocaleString('en-US');
const date = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const clock = iso => `${iso.slice(11, 16)} UTC`;
const root = run => `runs/${run.id}/`;
const source = $('#source');
const gallery = $('#gallery');
const more = $('#more');
const sort = $('#sort');
const instructions = $('#instructions');
const dialog = $('#viewer');
const panel = $('#panel');
const views = { play: 'Run', trace: 'Trace', details: 'Details' };
let runs = [];

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function link(text, href, download) {
  const node = element('a', text);
  node.href = href;
  if (download) node.download = download;
  return node;
}

async function load(path, signal) {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new Error(`Could not load ${path}`);
  return path.endsWith('.json') ? response.json() : response.text();
}

$('#read').onclick = () => instructions.showModal();
$('#instructions .close').onclick = () => instructions.close();

async function copyPrompt(button) {
  try {
    await navigator.clipboard.writeText(source.textContent);
    return true;
  } catch {
    button.after(source);
    source.hidden = false;
    source.className = 'sr';
    getSelection().selectAllChildren(source);
    let copied = false;
    try { copied = document.execCommand?.('copy'); } catch { /* fall back to the raw prompt */ }
    source.hidden = true;
    return copied;
  }
}
for (const button of document.querySelectorAll('.copy')) {
  const text = button.querySelector('span');
  const label = text.textContent;
  let timer;
  button.onclick = async () => {
    if (!await copyPrompt(button)) return location.assign('agents.md');
    text.textContent = 'Copied';
    clearTimeout(timer);
    timer = setTimeout(() => { text.textContent = label; }, 2000);
  };
}

function elapsed(ms) {
  if (ms == null) return '';
  if (ms < 1000) return `${ms} ms`;
  const secs = Math.round(ms / 1000);
  return [secs >= 3600 && `${Math.floor(secs / 3600)}h`, secs >= 60 && `${Math.floor(secs / 60) % 60}m`, `${secs % 60}s`].filter(Boolean).join(' ');
}

function dollars(cost) {
  return cost == null ? 'Unknown' : cost > 0 && cost < 0.0001 ? '<$0.0001' : `$${cost.toFixed(4)}`;
}

function tokens(row) {
  return [row.inputTokens != null && `${num(row.inputTokens)} in`, row.outputTokens != null && `${num(row.outputTokens)} out`].filter(Boolean).join(' / ');
}

function thinkingLabel(run) {
  const level = run.thinking || 'unreported'; // Older cached catalogs can lack this field.
  const label = level === 'xhigh' ? 'XHigh' : level.charAt(0).toUpperCase() + level.slice(1);
  return level === run.maxThinking && ['xhigh', 'high', 'on'].includes(level) ? `Max (${label})` : label;
}

function modelName(run) {
  return run.model
    .replace(/^([^/]+)\/(?=\1-)/i, '')
    .replace(/^(claude-\w+-\d+)-(\d+)$/i, '$1.$2')
    .replace(/[-_]/g, ' ')
    .replace(/\bgpt (\d)/gi, 'GPT-$1');
}

function populatePreview(preview, run) {
  const size = (run.gzipBytes / 1024).toFixed(1);
  const weight = preview.querySelector('.weight');
  weight.querySelector('b').textContent = size;
  weight.title = `${num(run.gzipBytes)} bytes of gzipped HTML`;
  // One dot per KB; the joint tracks how much of the 64 KB budget was used.
  const angle = 270 * Math.min(1, run.gzipBytes / 65536);
  preview.querySelector('.arc g').setAttribute('transform', `rotate(${angle} 100 100)`);
  preview.classList.toggle('screenshot', !run.figure);
  preview.querySelector('img').src = run.figure ?? root(run) + (run.thumbnail ?? run.preview);
}

function card(run) {
  const item = $('#card').content.firstElementChild.cloneNode(true);
  const find = name => item.querySelector(name);
  item.href = `#play/${run.id}`;
  populatePreview(find('.preview'), run);
  find('.name').textContent = run.title;
  find('time').dateTime = run.endedAt;
  find('time').textContent = date.format(new Date(run.endedAt));
  find('time').title = clock(run.endedAt);
  const heading = find('h3');
  heading.textContent = modelName(run);
  heading.title = run.model;
  find('.thinking').textContent = `Thinking: ${thinkingLabel(run)}`;
  const stats = find('.metrics');
  const tokenStats = element('div', null, 'tokens');
  const counts = [['↑', 'input', run.inputTokens], ['↓', 'output', run.outputTokens],
    ['R', 'cache read', run.cacheRead], ['W', 'cache write', run.cacheWrite]];
  for (const [symbol, label, value] of counts) {
    if (value == null || (!value && label.startsWith('cache'))) continue;
    const number = value >= 1e6 ? (value / 1e6).toFixed(1) + 'M' :
      value >= 1000 ? Math.round(value / 1000) + 'k' : value;
    const stat = element('span', number);
    stat.prepend(element('b', symbol));
    stat.title = `${num(value)} ${label} tokens`;
    stat.setAttribute('aria-label', stat.title);
    tokenStats.append(stat);
  }
  if (run.costUsd != null) {
    const cost = element('span', (run.costSource === 'estimated' ? '~' : '') +
      (run.costUsd && run.costUsd < .001 ? '<$0.001' : '$' + run.costUsd.toFixed(3)), 'cost');
    cost.title = `${dollars(run.costUsd)} · ${run.costSource}`;
    stats.append(cost, ' ');
  }
  if (run.durationMs != null) {
    const duration = element('span', elapsed(run.durationMs));
    duration.title = 'Duration';
    stats.append(duration, ' ');
  }
  const size = element('span', find('.weight').textContent, 'file-size');
  size.title = find('.weight').title;
  stats.append(size);
  if (tokenStats.childElementCount) stats.append(tokenStats);
  return item;
}

// Keep the gallery light: the catalog contains just card metadata. No HTML or
// trace from a submission is loaded until the reader explicitly requests it.
let observer;
function nextBatch() {
  observer?.unobserve(more);
  const start = gallery.childElementCount;
  // Two rows per batch, including narrow two-column phones.
  const columns = Number(getComputedStyle(gallery).getPropertyValue('--cols')) || 4;
  gallery.append(...runs.slice(start, start + 2 * columns).map(card));
  more.hidden = gallery.childElementCount >= runs.length;
  if (!more.hidden) observer?.observe(more);
}
if ('IntersectionObserver' in window) {
  observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) nextBatch();
  }, { rootMargin: '300px' });
}
more.onclick = nextBatch;

function sortGallery() {
  const key = sort.value;
  runs.sort((a, b) => {
    const byMetric = key === 'endedAt' ? 0 : (a[key] ?? Infinity) - (b[key] ?? Infinity);
    return byMetric || b.endedAt.localeCompare(a.endedAt);
  });
  gallery.replaceChildren();
  nextBatch();
}
sort.onchange = sortGallery;

const layouts = document.querySelectorAll('[data-layout]');
for (const button of layouts) {
  button.onclick = () => {
    for (const option of layouts) option.setAttribute('aria-pressed', option === button);
    gallery.classList.toggle('list', button.dataset.layout === 'list');
  };
}

function details(run, info) {
  const list = element('dl');
  const fields = {
    'Model': run.model, 'Provider': run.provider, 'Thinking level': thinkingLabel(run),
    'Cost (USD)': `${dollars(run.costUsd)}${run.costUsd == null ? '' : ` · ${run.costSource}`}`,
    'Tokens': tokens(run), 'Cache': run.cacheRead || run.cacheWrite ? [
      run.cacheRead != null && `${num(run.cacheRead)} read`, run.cacheWrite != null && `${num(run.cacheWrite)} written`,
    ].filter(Boolean).join(' / ') : '',
    'Finished': `${date.format(new Date(run.endedAt))} · ${clock(run.endedAt)}`,
    'Duration': elapsed(run.durationMs), 'Trace': `${num(run.events)} events · ${num(run.turns)} assistant turns`,
    'HTML': `${num(run.htmlBytes)} bytes`, 'Gzip (level 9)': `${num(run.gzipBytes)} / 65,536 bytes`,
  };
  for (const [key, value] of Object.entries(fields)) {
    if (!value) continue;
    const row = element('div');
    row.append(element('dt', key), element('dd', value));
    list.append(row);
  }
  const downloads = element('div', null, 'downloads');
  downloads.append(
    link('Download HTML', root(run) + 'entry.txt', `${run.id}.html`),
    link('View source', root(run) + 'entry.txt'),
    link('Full preview', root(run) + run.preview),
    link('Trace JSON', root(run) + 'trace.json', `${run.id}-trace.json`),
  );
  const summary = element('div', null, 'summary');
  const open = link('', `#play/${run.id}`);
  open.setAttribute('aria-label', 'Open interactive run');
  const preview = $('#card').content.querySelector('.preview').cloneNode(true);
  populatePreview(preview, run);
  open.append(preview);
  const note = element('div', null, 'note');
  const description = element('p', info.description);
  const expand = element('button', 'Read more');
  expand.setAttribute('aria-expanded', 'false');
  expand.onclick = () => {
    const expanded = note.classList.toggle('expanded');
    expand.textContent = expanded ? 'Show less' : 'Read more';
    expand.setAttribute('aria-expanded', expanded);
  };
  note.append(description, expand);
  summary.append(open, element('h3', run.title), note);
  panel.replaceChildren(summary, list, downloads);
  expand.hidden = description.scrollHeight <= description.clientHeight;
}

function eventView(event, index) {
  const item = element('section', null, 'event');
  const titles = { user: 'User', assistant: 'Assistant', toolResult: 'Tool result', model_change: 'Model', thinking_level_change: 'Thinking level' };
  const name = titles[event.role || event.type];
  const heading = element('h3', `${index + 1}. ${name}${event.toolName ? ` · ${event.toolName}` : ''}`);
  const annotation = [event.timestamp?.slice(11, 19), event.model, event.usage?.cost?.total != null && dollars(event.usage.cost.total)].filter(Boolean);
  heading.append(element('small', annotation.join(' · ')));
  item.append(heading);
  if (event.type) item.append(element('p', event.modelId || event.thinkingLevel));
  for (const block of event.content ?? []) {
    if (block.type === 'text') item.append(element(event.role === 'toolResult' ? 'pre' : 'p', block.text));
    else if (block.type === 'toolCall') {
      const args = block.arguments;
      const body = typeof args?.code === 'string' && Object.keys(args).length === 1
        ? args.code : JSON.stringify(args, null, 2);
      item.append(element('pre', `${block.name}\n${body}`));
    }
    else item.append(element('p', `[${block.mimeType || block.type} attachment omitted]`));
  }
  const raw = element('details');
  raw.append(element('summary', 'Event JSON'));
  raw.ontoggle = () => {
    if (raw.open && raw.childElementCount === 1) raw.append(element('pre', JSON.stringify(event, null, 2)));
  };
  item.append(raw);
  return item;
}

function traceView(run, events) {
  const tools = element('div', null, 'trace-tools');
  const input = element('input');
  input.type = 'search';
  input.placeholder = 'Search trace';
  input.setAttribute('aria-label', input.placeholder);
  const count = element('span');
  const list = element('div');
  const next = element('button', 'More events');
  const rows = events.map((event, index) => ({ event, index, text: JSON.stringify(event).toLowerCase() }));
  let matches;
  function append() {
    const start = list.childElementCount;
    list.append(...matches.slice(start, start + 40).map(row => eventView(row.event, row.index)));
    next.hidden = list.childElementCount >= matches.length;
  }
  input.oninput = () => {
    const query = input.value.trim().toLowerCase();
    matches = query ? rows.filter(row => row.text.includes(query)) : rows;
    count.textContent = `${matches.length} of ${events.length} events`;
    list.replaceChildren();
    append();
  };
  next.onclick = append;
  tools.append(input, count, link('Download JSON', root(run) + 'trace.json', `${run.id}-trace.json`));
  panel.replaceChildren(tools, list, next);
  input.oninput();
}

async function player(run, html) {
  const frame = element('iframe');
  frame.title = run.title;
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  // The opaque-origin frame has no access to the gallery, storage or popups.
  // Put the policy before any code, including submissions with no <head>.
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; worker-src blob:";
  // Let the dialog lay out the frame before its document boots. Entries
  // commonly size their canvas from clientWidth/innerWidth on first render;
  // a frame attached in the same task can report 0×0 and stay blank.
  panel.replaceChildren(frame);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  if (!frame.isConnected) return;
  frame.getBoundingClientRect();
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${html.replace(/^\s*<!doctype html>/i, '')}`;
}

let pending;
async function route() {
  pending?.abort();
  const [view, id] = location.hash.slice(1).split('/');
  const run = runs.find(item => item.id === id);
  if (!run || !Object.hasOwn(views, view)) {
    panel.replaceChildren();
    dialog.close();
    return;
  }
  dialog.dataset.view = view;
  $('#dialog-title').textContent = modelName(run);
  const tabs = $('#tabs');
  if (!tabs.children.length) {
    for (const title of Object.values(views)) tabs.append(link(title, '#'));
  }
  Object.keys(views).forEach((page, index) => {
    const tab = tabs.children[index];
    tab.href = `#${page}/${id}`;
    if (page === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  if (!dialog.open) dialog.showModal();
  panel.scrollTop = 0;
  panel.textContent = 'Loading…';
  pending = new AbortController();
  const { signal } = pending;
  const [file, render] = { play: ['entry.txt', player], details: ['run.json', details], trace: ['trace.json', traceView] }[view];
  try {
    const data = await load(root(run) + file, signal);
    if (!signal.aborted) await render(run, data);
  } catch {
    if (signal.aborted) return;
    const retry = element('button', 'Try again');
    retry.onclick = route;
    panel.replaceChildren(element('p', 'Could not load this submission.'), retry);
  }
}

function closeDialog() {
  history.replaceState(null, '', location.pathname + location.search);
  route();
}
$('#viewer .close').onclick = closeDialog;
dialog.oncancel = closeDialog;
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDialog();
};
window.addEventListener('hashchange', route);
try {
  runs = await load('catalog.json');
  gallery.setAttribute('aria-label', `Submissions (${num(runs.length)})`);
  $('#count').textContent = num(runs.length);
  sort.disabled = runs.length < 2;
  $('#status').hidden = runs.length > 0;
  $('#status').textContent = 'No submissions yet. Copy the prompt above to try the benchmark.';
  sortGallery();
} catch {
  $('#status').hidden = false;
  const retry = element('button', 'Reload the gallery');
  retry.onclick = () => location.reload();
  $('#status').replaceChildren('Could not load submissions. ', retry);
}
route();
