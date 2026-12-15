#!/usr/bin/env node
// Standalone submission client. Node 22+, no packages or local checkout needed.
import { isUtf8 } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const repo = 'D3MZ/humanbench';
export const LIMIT = 65_536;
const MB = 1024 * 1024;
const json = value => JSON.stringify(value, null, 2) + '\n';
const unique = values => [...new Set(values.filter(Boolean))];
const nonnegative = value => Number.isFinite(value) && value >= 0;

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function label(value, field, limit = 120) {
  check(typeof value === 'string' && value.trim() && value.length <= limit, `Invalid or missing ${field} (max ${limit} characters)`);
  return value.trim();
}

function timestamp(value) {
  const ms = new Date(value).getTime();
  check(Number.isFinite(ms), 'Expected an ISO timestamp or Unix milliseconds');
  return new Date(ms).toISOString();
}

function parseLog(text) {
  const input = text.trim();
  if (input.startsWith('[')) return JSON.parse(input);
  return input.split(/\r?\n/).flatMap((line, i) => {
    if (!line.trim()) return [];
    try { return [JSON.parse(line)]; }
    catch { throw new Error(`Invalid JSONL on line ${i + 1}`); }
  });
}

// Only observable events cross the boundary. Never copy a raw session, private
// reasoning, system instructions, extension state, binary payloads or signatures.
function blocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  check(Array.isArray(content), 'Expected message content as text or an array');
  return content.flatMap(part => {
    switch (part.type) {
      case 'text':
        check(typeof part.text === 'string', 'Invalid text block');
        return [{ type: 'text', text: part.text }];
      case 'toolCall':
        return [{ type: 'toolCall', id: part.id, name: label(part.name, 'tool name'), arguments: part.arguments }];
      case 'image': case 'audio': case 'file':
        return [{ type: part.type, mimeType: part.mimeType }];
      case 'thinking': case 'redactedThinking': case 'reasoning': return [];
      default: throw new Error(`Unsupported public content type: ${part.type}`);
    }
  });
}

function publicUsage(usage) {
  if (!usage) return;
  const keep = keys => Object.fromEntries(keys.filter(key => nonnegative(usage[key])).map(key => [key, usage[key]]));
  const result = keep(['input', 'output', 'cacheRead', 'cacheWrite', 'reasoning', 'imageOutput', 'totalTokens']);
  if (usage.cost) {
    const cost = usage.cost;
    result.cost = Object.fromEntries(['input', 'output', 'cacheRead', 'cacheWrite', 'total']
      .filter(key => nonnegative(cost[key])).map(key => [key, cost[key]]));
    if (typeof cost.totalFromProvider === 'boolean') result.cost.totalFromProvider = cost.totalFromProvider;
  }
  return result;
}

export function publicTrace(text) {
  const trace = [];
  for (const row of parseLog(text)) {
    const msg = row.type === 'message' ? row.message : row;
    const time = row.timestamp ?? msg.timestamp;
    const at = time == null ? {} : { timestamp: timestamp(time) };
    if (row.type === 'model_change') {
      trace.push({ ...at, type: row.type, provider: row.provider, modelId: row.modelId });
      continue;
    }
    if (row.type === 'thinking_level_change') {
      trace.push({ ...at, type: row.type, thinkingLevel: row.thinkingLevel });
      continue;
    }
    if (!msg.role || ['system', 'developer'].includes(msg.role)) continue;
    const role = msg.role === 'tool' ? 'toolResult' : msg.role;
    check(['user', 'assistant', 'toolResult'].includes(role), `Unsupported message role: ${role}. Export it as a public event first.`);
    const event = { ...at, role, content: blocks(msg.content) };
    if (role === 'assistant') {
      const { model, provider, stopReason } = msg;
      Object.assign(event, { model, provider, stopReason, usage: publicUsage(msg.usage) });
    }
    if (role === 'toolResult') {
      const { toolName, toolCallId, isError } = msg;
      Object.assign(event, { toolName, toolCallId, isError });
    }
    trace.push(event);
  }
  check(trace.some(e => e.role === 'user' && e.content.length) && trace.some(e => e.role === 'assistant' && e.content.length),
    'Provide the full public trace, including a user request and assistant output, not a prompt alone');
  return trace;
}

export function summarize(trace, metadata = {}) {
  const turns = trace.filter(e => e.role === 'assistant');
  const models = unique(turns.map(e => e.model));
  if (!models.length) models.push(...unique(trace.map(e => e.modelId)));
  if (!models.length) models.push(label(metadata.model, 'metadata.model'));
  const providers = unique(trace.map(e => e.provider));
  const levels = unique(trace.map(e => e.thinkingLevel));
  const times = trace.filter(e => e.role && e.timestamp).map(e => e.timestamp).sort();
  check(times.length || metadata.endedAt, 'Trace has no dates. Provide metadata.endedAt as a UTC timestamp.');
  const endedAt = times.at(-1) ?? timestamp(metadata.endedAt);
  const durationMs = times.length > 1 ? Date.parse(endedAt) - Date.parse(times[0]) : metadata.durationMs;
  const sum = (read, fallback) => {
    const values = turns.map(turn => read(turn.usage));
    return values.every(nonnegative) ? values.reduce((a, b) => a + b, 0) : fallback;
  };
  const cost = sum(u => u?.cost?.total);
  const costUsd = cost ?? metadata.costUsd;
  check(costUsd === null || nonnegative(costUsd), 'Missing or incomplete trace cost. Set metadata.costUsd to the full USD total or null for unknown.');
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
    model: label(models.join(' + '), 'model', 500),
    provider: providers.join(' + ') || metadata.provider,
    thinking: levels.join(' → ') || metadata.thinking,
    costUsd,
    costSource: costUsd === null ? 'unknown' : cost == null ? 'submitted' :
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

function previewName(bytes) {
  const ext = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' ? 'png' :
    bytes.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' :
    bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : null;
  check(ext && bytes.length > 24, 'Expected a PNG, JPEG or WebP preview');
  return `preview.${ext}`;
}

function read(path, maxBytes) {
  const stat = lstatSync(path);
  check(stat.isFile() && stat.size <= maxBytes, `Expected a regular file up to ${maxBytes / MB} MiB: ${path}`);
  return readFileSync(path);
}

// A bundle is the exact set of files that will be public. All paths are relative
// to the manifest. Only these named artifacts, never a whole directory, are sent.
export function bundle(path, prepared = false) {
  const data = JSON.parse(read(path, 2 * MB));
  const { id } = data;
  check(typeof id === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(id), 'id must be a lowercase slug (1–63 characters)');
  const title = label(data.title, 'title', 80);
  const description = label(data.description, 'description', 3000);
  const get = (file, max) => read(resolve(dirname(path), label(file, 'file path', 1024)), max);
  if (prepared) {
    check(data.entry === 'entry.txt' && data.trace === 'trace.json' && /^preview\.(png|webp|jpg)$/.test(data.preview),
      'Publish the prepared bundle, not the original manifest');
  }
  // Serve untrusted HTML as plain text. Only the sandboxed viewer executes it.
  const html = get(data.entry, 4 * MB);
  const size = measure(html);
  const image = get(data.preview, 4 * MB);
  const preview = previewName(image);
  check(!prepared || preview === data.preview, 'Preview extension does not match its contents');
  const trace = publicTrace(get(data.trace, 128 * MB).toString('utf8'));
  const metadata = {};
  for (const key of ['model', 'provider', 'thinking', 'costUsd', 'endedAt', 'durationMs', 'inputTokens', 'outputTokens', 'cacheRead', 'cacheWrite']) {
    if (!Object.hasOwn(data.metadata ?? {}, key)) continue;
    const value = data.metadata[key];
    if (['model', 'provider', 'thinking', 'endedAt'].includes(key)) metadata[key] = label(value, key);
    else {
      check((key === 'costUsd' && value === null) || nonnegative(value), `Invalid metadata.${key}`);
      metadata[key] = value;
    }
  }
  const summary = { id, title, preview, ...size, ...summarize(trace, metadata) };
  const run = { id, title, description, entry: 'entry.txt', preview, trace: 'trace.json', metadata };
  const files = new Map([
    ['run.json', Buffer.from(json(run))],
    ['trace.json', Buffer.from(json(trace))],
    ['entry.txt', html],
    [preview, image],
  ]);
  check(files.get('trace.json').length <= 24 * MB, 'Public trace exceeds 24 MiB');
  return { summary, files };
}

export function prepare(path, output) {
  const { files, summary } = bundle(path);
  const folder = resolve(output ?? join('prepared', summary.id));
  mkdirSync(dirname(folder), { recursive: true });
  mkdirSync(folder); // Never replace a previously reviewed bundle.
  for (const [name, bytes] of files) writeFileSync(join(folder, name), bytes);
  return { folder, summary };
}

function github() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN ||
    execFileSync('gh', ['auth', 'token', '--hostname', 'github.com'], { encoding: 'utf8' }).trim();
  return async (path, body) => {
    const response = await fetch(`https://api.github.com/repos/${path}`, {
      method: body ? 'POST' : 'GET', redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await response.json();
    check(response.ok, `GitHub ${response.status} on ${path}: ${data.message}`);
    return data;
  };
}

export async function publish(folder, api = github()) {
  const { files, summary } = bundle(join(folder, 'run.json'), true);
  const { id } = summary;
  for (const [name, bytes] of files) {
    if (name.startsWith('preview.')) continue;
    check(!/(?:github_pat_|gh[pousr]_|sk-(?:proj-)?|Bearer )[A-Za-z0-9_.-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(bytes.toString()),
      `Possible credentials in ${name}. Redact them before publication.`);
  }
  const head = await api(`${repo}/commits/main`);
  const index = await api(`${repo}/contents/docs/catalog.json?ref=${head.sha}`);
  const catalog = JSON.parse(Buffer.from(index.content, 'base64'));
  check(!catalog.some(item => item.id === id), `Run already exists: ${id}`);
  const upstream = await api(repo);
  let target = upstream;
  if (!upstream.permissions?.push) {
    target = await api(`${repo}/forks`, { default_branch_only: true });
    // GitHub creates forks asynchronously. Don't send any data until it's ready.
    for (let retry = 0; ; retry++) {
      try { await api(`${target.full_name}/git/ref/heads/main`); break; }
      catch (error) { if (retry >= 10) throw error; await wait(2000); }
    }
  }
  const dest = target.full_name;
  const tree = [];
  for (const [filename, bytes] of files) {
    const { sha } = await api(`${dest}/git/blobs`, { content: bytes.toString('base64'), encoding: 'base64' });
    tree.push({ path: `docs/runs/${id}/${filename}`, mode: '100644', type: 'blob', sha });
  }
  tree.push({ path: 'docs/catalog.json', mode: '100644', type: 'blob', content: json([summary, ...catalog]) });
  const next = await api(`${dest}/git/trees`, { base_tree: head.commit.tree.sha, tree });
  const message = `Add HumanBench64 run: ${id}`;
  const commit = await api(`${dest}/git/commits`, { message, tree: next.sha, parents: [head.sha] });
  const branch = `runs/${id}-${randomUUID().slice(0, 8)}`;
  await api(`${dest}/git/refs`, { ref: `refs/heads/${branch}`, sha: commit.sha });
  const pr = await api(`${repo}/pulls`, { title: message, head: `${target.owner.login}:${branch}`, base: 'main' });
  return pr.html_url;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, path, option] = process.argv.slice(2);
  try {
    if (command === 'prepare' && path) {
      const result = prepare(path, option);
      console.log(json(result));
      console.error('Local only. Review every file for private content and credentials before publishing.');
    } else if (command === 'publish' && path && option === '--reviewed') {
      console.log(json({ pullRequest: await publish(path) }));
    } else throw new Error('Usage: node submit.mjs prepare run.json [output-folder]\n       node submit.mjs publish prepared/<id> --reviewed');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
