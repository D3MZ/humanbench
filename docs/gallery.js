const $ = selector => document.querySelector(selector);
const num = n => n.toLocaleString('en-US');
const date = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium' });
const clock = iso => `${iso.slice(11, 16)} UTC`;
const root = run => `runs/${run.id}/`;
const prompt = $('#prompt');
const gallery = $('#gallery');
const more = $('#more');
const dialog = $('dialog');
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

let copyTimer;
function updateEditor() {
  clearTimeout(copyTimer);
  $('#copy span').textContent = 'Copy';
  $('#reset').hidden = prompt.value === prompt.defaultValue;
  $('#edit').hidden = !$('#reset').hidden;
  $('#copy').disabled = !prompt.value.trim();
  prompt.style.height = '0px';
  prompt.style.height = `${prompt.scrollHeight}px`;
}
prompt.addEventListener('input', updateEditor);
window.addEventListener('resize', updateEditor);
$('#edit').onclick = () => prompt.focus();
$('#reset').onclick = () => {
  prompt.value = prompt.defaultValue;
  updateEditor();
  prompt.focus();
};
$('#copy').onclick = async () => {
  const text = $('#copy span');
  const instructions = prompt.value;
  try {
    await navigator.clipboard.writeText(instructions);
    if (prompt.value !== instructions) return;
    text.textContent = 'Copied';
  } catch {
    prompt.select();
    let copied = false;
    try { copied = document.execCommand?.('copy'); } catch { /* keep the text selected */ }
    text.textContent = copied ? 'Copied' : 'Selected';
  }
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { text.textContent = 'Copy'; }, 2000);
};

async function loadPrompt() {
  $('#prompt-error').hidden = true;
  prompt.hidden = false;
  try {
    const text = await load('agents.md');
    if (!text.trim()) throw new Error('Empty prompt');
    prompt.defaultValue = text;
    prompt.placeholder = '';
    prompt.disabled = $('#edit').disabled = false;
    updateEditor();
  } catch {
    prompt.hidden = true;
    $('#prompt-error').hidden = false;
  }
}
$('#retry-prompt').onclick = loadPrompt;
loadPrompt();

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

function card(run) {
  const item = $('#card').content.firstElementChild.cloneNode(true);
  const find = name => item.querySelector(name);
  for (const [view, title] of Object.entries(views)) {
    const action = find(view === 'play' ? '.preview' : `.${view}`);
    action.href = `#${view}/${run.id}`;
    action.setAttribute('aria-label', `${title}: ${run.title}`);
  }
  const image = find('img');
  image.onload = () => {
    find('.preview').style.aspectRatio = `${image.naturalWidth} / ${image.naturalHeight}`;
  };
  image.src = root(run) + run.preview;
  find('.preview').title = run.title;
  find('time').dateTime = run.endedAt;
  find('time').textContent = date.format(new Date(run.endedAt));
  if (run.costUsd != null) find('.price').textContent = `${run.costSource === 'estimated' ? 'Est. ' : ''}${dollars(run.costUsd)}`;
  find('.model').textContent = run.model.replace(/\bgpt-([\d.]+)-([a-z])/g, (_, version, letter) => `GPT-${version} ${letter.toUpperCase()}`);
  if (run.thinking) find('.thinking').textContent = run.thinking[0].toUpperCase() + run.thinking.slice(1);
  find('.numbers').textContent = [`${num(run.gzipBytes)} B`, elapsed(run.durationMs), clock(run.endedAt)].filter(Boolean).join(' · ');
  find('.numbers').title = 'Gzipped HTML size · Run duration · Completion time';
  if (tokens(run)) find('.tokens').textContent = `Tokens ${tokens(run)}`;
  return item;
}

// Keep the gallery light: the catalog contains just card metadata. No HTML or
// trace from a submission is loaded until the reader explicitly requests it.
let observer;
function nextBatch() {
  observer?.unobserve(more);
  const start = gallery.childElementCount;
  gallery.append(...runs.slice(start, start + 12).map(card));
  more.hidden = gallery.childElementCount >= runs.length;
  if (!more.hidden) observer?.observe(more);
}
if ('IntersectionObserver' in window) {
  observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) nextBatch();
  }, { rootMargin: '550px' });
}
more.onclick = nextBatch;

function details(run, info) {
  const list = element('dl');
  const fields = {
    'Model': run.model, 'Provider': run.provider, 'Thinking level': run.thinking,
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
  const description = element('p', info.description);
  panel.replaceChildren(description, list, downloads);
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

function player(run, html) {
  const frame = element('iframe');
  frame.title = run.title;
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.referrerPolicy = 'no-referrer';
  // The opaque-origin frame has no access to the gallery, storage or popups.
  // Put the policy before any code, including submissions with no <head>.
  const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; worker-src blob:";
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">${html.replace(/^\s*<!doctype html>/i, '')}`;
  panel.replaceChildren(frame);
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
  $('#dialog-title').textContent = run.title;
  const tabs = $('#tabs');
  tabs.replaceChildren();
  if (!dialog.open) dialog.showModal();
  panel.scrollTop = 0;
  for (const [page, title] of Object.entries(views)) {
    const tab = link(title, `#${page}/${id}`);
    if (page === view) tab.setAttribute('aria-current', 'page');
    tabs.append(tab);
  }
  panel.textContent = 'Loading…';
  pending = new AbortController();
  const { signal } = pending;
  const [file, render] = { play: ['entry.txt', player], details: ['run.json', details], trace: ['trace.json', traceView] }[view];
  try {
    const data = await load(root(run) + file, signal);
    if (!signal.aborted) render(run, data);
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
$('#close').onclick = closeDialog;
dialog.oncancel = closeDialog;
dialog.onclick = event => {
  if (event.target !== dialog) return;
  const bounds = dialog.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeDialog();
};
window.addEventListener('hashchange', route);
try {
  runs = await load('catalog.json');
  $('#count').textContent = num(runs.length);
  $('#status').hidden = runs.length > 0;
  $('#status').textContent = 'No submissions yet. Copy the prompt above to try the benchmark.';
  nextBatch();
  // A single entry shares its row with the prompt at desktop widths.
  updateEditor();
} catch {
  $('#status').hidden = false;
  const retry = element('button', 'Reload the gallery');
  retry.onclick = () => location.reload();
  $('#status').replaceChildren('Could not load submissions. ', retry);
}
route();
