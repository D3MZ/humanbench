#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { clean } from './privacy.mjs';
import { records } from './trace.mjs';
import MarkdownIt from 'markdown-it';
import { isUtf8 } from 'node:buffer';
import { gzipSync } from 'node:zlib';
import { rmSync, cpSync, existsSync, readdirSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { basename, dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Keep the 64 KiB target. Across 15 entries, the largest level-9 gzip
// increase from local zlib 1.2.12 to CI Node 22.23.5 was 531 bytes
// (63-astra-max-clinical: 63,018 → 63,549). Report actual sizes unchanged.
export const LIMIT = 65_536 + 531;
const json = value => JSON.stringify(value, null, 2) + '\n';
const unique = values => [...new Set(values.filter(Boolean))];
const nonnegative = value => Number.isFinite(value) && value >= 0;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function label(value, field) {
  check(typeof value === 'string' && value.trim(), `Invalid or missing ${field}`);
  return value.trim();
}

function thinkingLevel(value, field) {
  const level = label(value, field).toLowerCase();
  return level === 'none' ? 'off' : level;
}

function timestamp(value) {
  const ms = new Date(typeof value === "number" && value >= 1e9 && value < 1e11 ? value * 1000 : value).getTime();
  check(Number.isFinite(ms), 'Expected an ISO timestamp or Unix milliseconds');
  return new Date(ms).toISOString();
}

// Convert public harness events to the viewer's message format. Only select
// observable fields. Never spread session records into the published trace.
function callBlock(call) {
  const fn = call.function ?? call;
  return { type: 'toolCall', id: call.call_id ?? call.tool_use_id ?? call.id, name: fn.name ?? fn.tool ?? call.type,
    arguments: fn.arguments ?? fn.input ?? fn.args ?? fn.content };
}

function* messages(row) {
  if (!row || typeof row !== 'object') return;
  if (Array.isArray(row.choices)) {
    for (const choice of row.choices) if (choice.message) yield* messages({ model: row.model, usage: row.usage, ...choice.message });
    return;
  }
  const msg = row.type === 'response_item' ? row.payload : row.message?.role ? row.message : row;
  if (!msg || ['analysis', 'reasoning'].includes(msg.channel)) return;
  const kind = String(msg.role ?? msg.author?.role ?? msg.speaker ?? msg.from ?? msg.type).toLowerCase();
  if (['system', 'developer', 'reasoning', 'thinking'].includes(kind)) return;
  if (kind === 'item.completed') {
    const item = msg.item;
    if (!item) return;
    if (item.type === 'agent_message') yield { role: 'assistant', content: item.text };
    if (['command_execution', 'mcp_tool_call', 'web_search', 'file_change'].includes(item.type)) {
      const name = item.tool ?? item.type;
      const args = item.arguments ?? item.action ?? item.changes ?? { command: item.command };
      yield { role: 'assistant', content: [callBlock({ id: item.id, name, arguments: args })] };
      yield { role: 'toolResult', toolName: name, toolCallId: item.id, isError: item.status === 'failed',
        content: item.aggregated_output ?? item.result?.content ?? JSON.stringify(item.results ?? item.error ?? item.status ?? '') };
    }
    return;
  }
  if (['tool_call', 'function_call', 'custom_tool_call', 'tool_use', 'toolcall'].includes(kind)) {
    yield { role: 'assistant', content: [callBlock(msg)] };
    return;
  }
  if (['tool', 'toolresult', 'tool_result', 'function', 'function_call_output', 'custom_tool_call_output'].includes(kind)) {
    const value = msg.content ?? msg.output ?? msg.result;
    const structured = Array.isArray(value) && value.every(part => typeof part === 'string' || part?.type || typeof part?.text === 'string');
    yield { role: 'toolResult', toolName: msg.toolName ?? msg.tool_name ?? msg.name,
      toolCallId: msg.toolCallId ?? msg.tool_call_id ?? msg.call_id ?? msg.tool_use_id,
      isError: msg.isError ?? msg.is_error, content: structured || typeof value === 'string' ? value : JSON.stringify(value ?? null) };
    return;
  }
  const role = ({ human: 'user', client: 'user', prompt: 'user', model: 'assistant', ai: 'assistant', bot: 'assistant', agent: 'assistant', gpt: 'assistant', assistant_message: 'assistant', user_message: 'user', agent_message: 'assistant' })[kind] ?? kind;
  if (!['assistant', 'user'].includes(role)) return;
  const body = msg.content?.parts ?? msg.content ?? msg.text ?? msg.parts ?? msg.value ?? msg.message ?? [];
  const parts = (Array.isArray(body) ? body : [body]).map(part => {
    if (part?.thought || part?.channel === 'analysis') return null;
    if (part?.functionCall) return callBlock(part.functionCall);
    if (part?.functionResponse) {
      const { id, name, response } = part.functionResponse;
      return { type: 'tool_result', tool_use_id: id, name, content: response };
    }
    return part;
  }).filter(Boolean);
  const content = parts.filter(p => p?.type !== 'tool_result');
  for (const call of msg.tool_calls ?? []) content.push(callBlock(call));
  if (msg.function_call) content.push(callBlock(msg.function_call));
  for (const part of parts) if (part?.type === 'tool_result') yield* messages(part);
  if (content.length || (role === 'assistant' && Array.isArray(body) && !body.length)) yield { ...msg, role, content };
}

// Only observable events cross the boundary. Never copy a raw session, private
// reasoning, system instructions, extension state, binary payloads or signatures.
function blocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  check(Array.isArray(content), 'Expected message content as text or an array');
  return content.flatMap(part => {
    if (typeof part === 'string') return [{ type: 'text', text: part }];
    if (!part || part.thought || part.channel === 'analysis') return [];
    if (!part.type && typeof part.text === 'string') return [{ type: 'text', text: part.text }];
    switch (part.type) {
      case 'tool_use': case 'tool_call': case 'function_call': return [callBlock(part)];
      case 'input_text': case 'output_text':
      case 'text':
        check(typeof part.text === 'string', 'Invalid text block');
        return [{ type: 'text', text: part.text }];
      case 'toolCall':
        return [{ type: 'toolCall', id: part.id, name: label(part.name, 'tool name'), arguments: part.arguments }];
      case 'image': case 'audio': case 'file':
        return [{ type: part.type, mimeType: part.mimeType }];
      case 'thinking': case 'redactedThinking': case 'reasoning': return [];
      default: return [];
    }
  });
}

function publicUsage(usage) {
  if (!usage) return;
  const keep = keys => Object.fromEntries(keys.filter(key => nonnegative(usage[key])).map(key => [key, usage[key]]));
  const result = keep(['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning', 'imageOutput', 'totalTokens']);
  for (const [field, value] of Object.entries({
    input: usage.input_tokens ?? usage.prompt_tokens ?? usage.promptTokenCount, output: usage.output_tokens ?? usage.completion_tokens ?? usage.candidatesTokenCount,
    cacheRead: usage.cache_read_input_tokens ?? usage.cached ?? usage.input_tokens_details?.cached_tokens,
    cacheWrite: usage.cache_creation_input_tokens,
  })) if (nonnegative(value)) result[field] ??= value;
  if (nonnegative(usage.cost)) result.cost = { total: usage.cost };
  else if (usage.cost) {
    const cost = usage.cost;
    result.cost = Object.fromEntries(['input', 'output', 'cacheRead', 'cacheWrite', 'total']
      .filter(key => nonnegative(cost[key])).map(key => [key, cost[key]]));
    if (typeof cost.totalFromProvider === 'boolean') result.cost.totalFromProvider = cost.totalFromProvider;
  }
  return result;
}

export function publicTrace(text, prompt) {
  const trace = [];
  for (const row of records(text)) {
    if (!row || typeof row !== 'object') continue;
    const msg = row.message?.role ? row.message : row;
    const time = row.timestamp ?? msg.timestamp ?? row.created_at ?? row.createdAt ?? row.created;
    const at = time == null ? {} : { timestamp: timestamp(time) };
    if (row.type === 'model_change') {
      trace.push({ ...at, type: row.type, provider: row.provider, modelId: row.modelId });
      continue;
    }
    if (row.type === 'thinking_level_change') {
      trace.push({ ...at, type: row.type, thinkingLevel: thinkingLevel(row.thinkingLevel, 'thinkingLevel') });
      continue;
    }
    for (const message of messages(row)) {
      const { role, content, model, provider, stopReason, usage, toolName, toolCallId, isError } = message;
      const event = { ...at, role, content: blocks(content) };
      if (role === 'assistant') Object.assign(event, { model, provider, stopReason, usage: publicUsage(usage) });
      if (role === 'toolResult') Object.assign(event, { toolName, toolCallId, isError });
      trace.push(event);
    }
  }
  if (typeof prompt === 'string' && prompt.trim() && !trace.some(e => e.role === 'user' && e.content.length)) {
    trace.unshift({ role: 'user', content: blocks(prompt) });
  }
  check(trace.some(e => e.role === 'user' && e.content.length) && trace.some(e => e.role === 'assistant' && e.content.length),
    'Provide the full public trace, including a user request and assistant output, include the original prompt in metadata.prompt for output-only exports');
  return clean(trace);
}

export function summarize(trace, metadata = {}) {
  const turns = trace.filter(e => e.role === 'assistant');
  const models = unique(turns.map(e => e.model));
  if (!models.length) models.push(...unique(trace.map(e => e.modelId)));
  if (!models.length) models.push(label(metadata.model, 'metadata.model'));
  const providers = unique(trace.map(e => e.provider));
  // A harness can change its initial default before the first request. Only
  // levels in effect for assistant turns belong on the preview.
  const levels = new Set();
  let active = metadata.thinking ?? 'unreported';
  for (const event of trace) {
    if (event.type === 'thinking_level_change') active = event.thinkingLevel;
    if (event.role === 'assistant') levels.add(thinkingLevel(active, 'metadata.thinking'));
  }
  const thinking = levels.size > 1 ? 'mixed' : [...levels][0];
  const times = trace.filter(e => e.role && e.timestamp).map(e => e.timestamp).sort();
  const completion = metadata.endedAt ?? turns.at(-1)?.timestamp;
  check(completion != null, 'Missing completion timestamp. Provide metadata.endedAt as a UTC timestamp.');
  const endedAt = timestamp(completion);
  const durationMs = times.length > 1 ? Date.parse(times.at(-1)) - Date.parse(times[0]) : metadata.durationMs;
  const sum = (read, fallback) => {
    const values = turns.map(turn => read(turn.usage));
    return values.every(nonnegative) ? values.reduce((a, b) => a + b, 0) : fallback;
  };
  const cost = sum(u => u?.cost?.total);
  const costUsd = cost ?? metadata.costUsd;
  check(nonnegative(costUsd), 'Missing or incomplete trace cost. Set metadata.costUsd to the full run cost in USD. Mark estimates with metadata.costSource = "estimated".');
  const numbers = {
    durationMs,
    inputTokens: sum(u => u?.input, metadata.inputTokens),
    outputTokens: sum(u => u?.output, metadata.outputTokens),
    cacheRead: sum(u => u?.cacheRead, metadata.cacheRead),
    cacheWrite: sum(u => u?.cacheWrite, metadata.cacheWrite),
  };
  for (const [field, value] of Object.entries(numbers)) {
    check(value == null || (Number.isSafeInteger(value) && value >= 0), `Invalid ${field}`);
  }
  return {
    model: label(models.join(' + '), 'model'),
    provider: providers.join(' + ') || metadata.provider,
    thinking,
    costUsd,
    costSource: cost == null ? metadata.costSource ?? 'submitted' :
      turns.some(e => e.usage.cost.totalFromProvider === false) ? 'estimated' : 'trace',
    endedAt, ...numbers, events: trace.length, turns: turns.length,
  };
}

// This is a quick preflight, not a proof that arbitrary JS works offline. The
// viewer also isolates each entry and denies external resource requests.
export function measure(bytes) {
  check(isUtf8(bytes), 'Entry must be UTF-8 HTML');
  const html = bytes.toString();
  check(/<(?:!doctype\s+html|html|script|canvas|svg|body)\b/i.test(html), 'Expected a self-contained HTML document');
  const gzipBytes = gzipSync(bytes, { level: 9 }).length;
  check(gzipBytes <= LIMIT, `Entry is ${gzipBytes} bytes gzipped; maximum is ${LIMIT}`);
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script\s*>/gi, '$1');
  const resources = /<(?:script|img|source|link|iframe|audio|video|embed|object)\b[^>]*?\s(?:src|href|poster|data)\s*=\s*["']?([^\s"'>]+)/gi;
  for (const [, url] of markup.matchAll(resources)) {
    check(/^(?:data:|#)/i.test(url), 'Embed all resources inside the HTML file');
  }
  return { htmlBytes: bytes.length, gzipBytes };
}

export const PREVIEW = Object.freeze({ width: 432, height: 768, name: 'preview.png' });

function checkPreview(bytes) {
  check(Buffer.isBuffer(bytes) && bytes.length > 24 && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
    'Expected a PNG preview rendered by CI');
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  check(width === PREVIEW.width && height === PREVIEW.height,
    `Preview must be ${PREVIEW.width}×${PREVIEW.height}, got ${width}×${height}`);
  return PREVIEW.name;
}

function refreshPreview(directory, image) {
  const preview = checkPreview(image);
  for (const name of readdirSync(directory)) {
    if (/^preview\.(?:png|webp|jpg)$/.test(name) && name !== preview) rmSync(join(directory, name));
  }
  writeFileSync(join(directory, preview), image);
  const manifest = join(directory, 'run.json');
  const run = JSON.parse(readFileSync(manifest, 'utf8'));
  if (run.preview !== preview) writeFileSync(manifest, json({ ...run, preview }));
  return preview;
}

function read(path) {
  check(lstatSync(path).isFile(), `Expected a regular file: ${path}`);
  return readFileSync(path);
}

export function submissionId(folder) {
  return createHash('sha256').update(folder).digest('hex').slice(0, 24);
}

// A bundle is the exact set of files that will be public. All paths are relative
// to the manifest. Only these named artifacts, never a whole directory, are sent.
export function bundle(path, image) {
  const safe = (name, bytes) => {
    check(!/(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|Bearer )[A-Za-z0-9_.-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(bytes.toString()),
      `Possible credentials in ${name}. Redact them before publication.`);
    return bytes;
  };
  const data = clean(JSON.parse(safe('run.json', read(path))));
  const names = readdirSync(dirname(path)).sort();
  check(names.length === 3 && names[0] === 'index.html' && names[1] === 'run.json' && names[2] === 'trace.json',
    'Expected exactly three submission files');
  data.entry = names[0];
  data.trace = names[2];
  const id = submissionId(basename(dirname(path)));
  const title = label(data.title, 'title');
  const description = label(data.description, 'description');
  const get = file => read(resolve(dirname(path), label(file, 'file path')));
  // Serve untrusted HTML as plain text. Only the sandboxed viewer executes it.
  const html = safe(data.entry, get(data.entry));
  const size = measure(html);
  const preview = checkPreview(image);
  const trace = publicTrace(safe(data.trace, get(data.trace)).toString('utf8'), data.metadata?.prompt);
  const metadata = {};
  if (Object.hasOwn(data.metadata ?? {}, 'costSource')) {
    check(['submitted', 'estimated'].includes(data.metadata.costSource), 'Invalid metadata.costSource');
    metadata.costSource = data.metadata.costSource;
  }
  for (const key of ['model', 'provider', 'thinking', 'costUsd', 'endedAt', 'durationMs', 'inputTokens', 'outputTokens', 'cacheRead', 'cacheWrite']) {
    if (!Object.hasOwn(data.metadata ?? {}, key)) continue;
    const value = data.metadata[key];
    if (['model', 'provider', 'thinking', 'endedAt'].includes(key)) metadata[key] = label(value, key);
    else {
      check(nonnegative(value), `Invalid metadata.${key}`);
      metadata[key] = value;
    }
  }
  const summary = { id, title, preview, ...size, ...summarize(trace, metadata) };
  metadata.thinking = summary.thinking;
  if (Object.hasOwn(data.metadata ?? {}, 'maxThinking')) {
    metadata.maxThinking = thinkingLevel(data.metadata.maxThinking, 'metadata.maxThinking');
    summary.maxThinking = metadata.maxThinking;
  }
  const run = { id, title, description, entry: 'entry.txt', preview, trace: 'trace.json', metadata };
  const files = new Map([
    ['run.json', Buffer.from(json(run))],
    ['trace.json', Buffer.from(json(trace))],
    ['entry.txt', html],
    [preview, image],
  ]);
  return { summary, files };
}

// Git identifies a run by its directory tree, so unchanged entries need no file reads.
export function revisions(ref) {
  const listing = execFileSync('git', ['ls-tree', '-z', ref + ':submissions'], { encoding: 'utf8', maxBuffer: Infinity });
  return Object.fromEntries(listing.split('\0').filter(Boolean).map(record => {
    const offset = record.indexOf('\t');
    return [submissionId(record.slice(offset + 1)), record.slice(0, offset).split(' ')[2]];
  }));
}

export function build(source, site, previous = {}, current = {}, previews = new Map(), thumbnails = new Map()) {
  mkdirSync(site, { recursive: true });
  const indexPath = join(site, 'catalog.json');
  const published = existsSync(indexPath) ? JSON.parse(readFileSync(indexPath)) : [];
  const saved = new Map(published.map(row => [row.id, row]));
  const catalog = published.filter(row => !Object.hasOwn(previous, row.id));
  const runs = [];
  for (const item of readdirSync(source, { withFileTypes: true })) {
    if (item.name === '.DS_Store') continue;
    check(item.isDirectory(), 'Expected only submission directories');
    const id = submissionId(item.name);
    const directory = join(site, 'runs', id);
    if (current[id] && previous[id] === current[id] && saved.has(id) && existsSync(join(directory, 'run.json'))) {
      const row = { ...saved.get(id) };
      const image = previews.get(item.name);
      if (image) {
        row.preview = refreshPreview(directory, image);
        delete row.thumbnail; // refreshPreview removes the old WebP as well.
      }
      catalog.push(row);
      continue;
    }
    const image = previews.get(item.name);
    check(image, `Missing rendered preview for ${item.name}`);
    const run = bundle(join(source, item.name, 'run.json'), image);
    catalog.push(run.summary);
    runs.push(run);
  }
  for (const id of Object.keys(previous)) {
    if (previous[id] !== current[id]) rmSync(join(site, 'runs', id), { recursive: true, force: true });
  }
  for (const name of readdirSync('docs')) {
    if (name !== 'runs') cpSync(join('docs', name), join(site, name), { recursive: true });
  }
  const md = new MarkdownIt();
  const markdown = readFileSync('docs/agents.md', 'utf8');
  const index = join(site, 'index.html');
  const page = readFileSync(index, 'utf8')
    .replace('<!-- title -->', () => md.renderInline(markdown.split('\n')[0].replace(/^# /, '')))
    .replace('<!-- markdown -->', () => md.render(markdown.slice(markdown.indexOf('\n'))))
    .replace('<!-- source -->', () => md.utils.escapeHtml(markdown));
  writeFileSync(index, page);
  for (const { summary, files } of runs) {
    const folder = join(site, 'runs', summary.id);
    mkdirSync(folder, { recursive: true });
    for (const [name, bytes] of files) writeFileSync(join(folder, name), bytes);
  }
  for (const row of catalog) {
    // Optional cutouts are artwork for a specific revision, never a substitute
    // for the full CI preview. New and changed submissions use the screenshot.
    const figure = `figures/${current[row.id]}.webp`;
    if (current[row.id] && existsSync(join('docs', figure))) row.figure = figure;
    else delete row.figure;
    const bytes = thumbnails.get(row.id);
    if (!bytes) continue;
    row.thumbnail = 'preview.webp';
    writeFileSync(join(site, 'runs', row.id, row.thumbnail), bytes);
  }
  catalog.sort((a, b) => b.endedAt.localeCompare(a.endedAt));
  writeFileSync(join(site, 'catalog.json'), json(catalog));
  console.log('Prepared %d runs, reused %d', runs.length, catalog.length - runs.length);
  return catalog;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const site = process.argv[2] ?? '_site';
  if (!existsSync(join(site, 'trees.json'))) {
    execFileSync('git', ['worktree', 'add', '--detach', site, 'origin/gallery-data']);
  }
  const previous = JSON.parse(readFileSync(join(site, 'trees.json')));
  const current = revisions('HEAD');
  const published = existsSync(join(site, 'catalog.json')) ? JSON.parse(readFileSync(join(site, 'catalog.json'))) : [];
  const saved = new Map(published.map(row => [row.id, row]));
  const pending = [];
  for (const item of readdirSync('submissions', { withFileTypes: true })) {
    if (item.name === '.DS_Store') continue;
    if (!item.isDirectory()) continue;
    const id = submissionId(item.name);
    const directory = join(site, 'runs', id);
    let reusable = current[id] && previous[id] === current[id] && saved.has(id) &&
      saved.get(id).preview === PREVIEW.name && existsSync(join(directory, 'run.json')) &&
      existsSync(join(directory, PREVIEW.name));
    if (reusable) {
      try {
        checkPreview(readFileSync(join(directory, PREVIEW.name)));
      } catch {
        reusable = false;
      }
    }
    if (!reusable || !saved.get(id).thumbnail || !existsSync(join(directory, 'preview.webp'))) {
      pending.push({ name: item.name, id, reusable });
    }
  }
  const previews = new Map();
  const thumbnails = new Map();
  if (pending.length) {
    const { PreviewRenderer } = await import('./render.mjs');
    const renderer = await PreviewRenderer.open();
    try {
      for (const { name, id, reusable } of pending) {
        if (!reusable) {
          const entry = join('submissions', name, 'index.html');
          check(existsSync(entry), `Missing index.html in submissions/${name}`);
          previews.set(name, await renderer.render(readFileSync(entry, 'utf8')));
        }
        // Backfill cached PNGs without running old submissions again.
        const png = previews.get(name) ?? readFileSync(join(site, 'runs', id, PREVIEW.name));
        thumbnails.set(id, await renderer.thumbnail(png));
      }
    } finally {
      await renderer.close();
    }
  }
  build('submissions', site, previous, current, previews, thumbnails);
  writeFileSync(join(site, 'trees.json'), json(current));
}

