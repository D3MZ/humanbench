import assert from 'node:assert/strict';
import test from 'node:test';
import { publicTrace, summarize } from '../build.mjs';

const prompt = { role: 'user', content: 'Build' };
const reply = { role: 'assistant', content: 'Done' };
const tool = { id: '1', name: 'read', args: { file: 'a' } };
const timestamp = '2026-01-02T03:04:05Z';
const jsonl = rows => rows.map(row => JSON.stringify(row)).join('\n');
const read = data => publicTrace(typeof data === 'string' ? data : JSON.stringify(data));

for (const [name, data] of Object.entries({
  'Claude Code JSONL': jsonl([{ type: 'user', message: prompt }, { type: 'assistant', message: {
    ...reply, content: [{ type: 'thinking', thinking: 'private' }, { type: 'text', text: 'Done' }] } }]),
  'Pi, OpenClaw and oh-my-pi': jsonl([{ type: 'session', cwd: 'private' }, ...[prompt, reply].map(message => ({ type: 'message', message }))]),
  'Cline and Roo API history': [prompt, { ...reply, content: [{ type: 'text', text: 'Done' }] }],
  'Hermes and OpenAI messages': { messages: [{ role: 'system', content: 'private' }, prompt, reply] },
  'Codex rollout': jsonl([{ type: 'event_msg', payload: { type: 'user_message', message: 'Build' } },
    ...[prompt, reply].map(payload => ({ type: 'response_item', payload: { type: 'message', ...payload } }))]),
  'Codex exec': { prompt: 'Build', events: [{ type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }] },
  'OpenAI Responses': { input: 'Build', output: [{ ...reply, content: [{ type: 'output_text', text: 'Done' }] }] },
  'OpenAI stream with final snapshot': { prompt: 'Build', events: [
    { type: 'response.output_item.done', item: reply }, { type: 'response.completed', response: { output: [reply] } }] },
  'OpenCode CLI': { prompt: 'Build', events: [{ type: 'text', part: { type: 'text', text: 'Done' } }] },
  'Gemini CLI stream': jsonl([{ type: 'message', ...prompt }, { type: 'message', ...reply, delta: true }]),
  'VS Code chat': { requests: [{ message: { text: 'Build' }, response: [{ kind: 'thinking', value: 'private' }, { value: 'Done' }] }] },
  'ChatGPT selected branch': { current_node: 'b', mapping: {
    a: { message: { author: prompt, content: { content_type: 'text', parts: ['Build'] } } },
    b: { parent: 'a', message: { author: reply, content: { content_type: 'text', parts: ['Done'] } } },
    c: { parent: 'a', message: { author: reply, content: { content_type: 'text', parts: ['private'] } } },
  } },
  'LangChain': [{ type: 'human', data: prompt }, { type: 'ai', data: reply }],
  'Aider history': '# aider chat started at 2026-01-02\n> private\n#### Build\n\nDone\n',
  'OpenHands trajectory': { trajectory: [{ action: 'message', source: 'user', args: prompt }, { action: 'message', source: 'agent', args: reply }] },
})) test(name, () => {
  const events = read(data);
  assert.deepEqual(events.map(e => [e.role, e.content[0].text.trim()]), [['user', 'Build'], ['assistant', 'Done']]);
  assert.doesNotMatch(JSON.stringify(events), /private/);
});

for (const [name, data] of Object.entries({
  'OpenCode export': { messages: [{ info: { role: 'user' }, parts: [{ type: 'text', text: 'Build' }] },
    { info: { role: 'assistant', modelID: 'test', time: { completed: Date.parse(timestamp) }, cost: 2 },
      parts: [{ type: 'reasoning', text: 'private' }, { type: 'tool', tool: 'read', callID: '1', state: { input: tool.args, output: 'ok' } }] }] },
  'Gemini CLI recording': jsonl([{ id: 'u', type: 'user', content: [{ text: 'Build' }] },
    { id: 'a', type: 'gemini', content: '', thoughts: ['private'], toolCalls: [tool] },
    { $patch: { id: 'a', toolCalls: [{ id: '1', result: [{ text: 'ok' }] }] } }]),
  'Gemini API': { contents: [prompt, { role: 'model', parts: [{ functionCall: tool }] },
    { role: 'user', parts: [{ functionResponse: { id: '1', name: 'read', response: 'ok' } }] }] },
  'Cursor CLI': [prompt, ...['started', 'completed'].map(subtype => ({ type: 'tool_call', subtype, call_id: '1',
    tool_call: { read: { args: tool.args, result: 'ok' } } }))],
  'Copilot CLI': [{ type: 'user.message', data: prompt }, { type: 'tool.execution_start', data: { toolCallId: '1', toolName: 'read', arguments: tool.args } },
    { type: 'tool.execution_complete', data: { toolCallId: '1', result: { content: 'ok' } } }],
  'Goose': { conversation: [prompt, { role: 'assistant', content: [{ type: 'toolRequest', id: '1', toolCall: { value: { name: 'read', arguments: tool.args } } }] },
    { role: 'user', content: [{ type: 'toolResponse', id: '1', toolResult: { value: [{ type: 'text', text: 'ok' }] } }] }] },
})) test(name + ' preserves tool linkage', () => {
  const events = read(data);
  assert.deepEqual(events.map(e => e.role), ['user', 'assistant', 'toolResult']);
  assert.deepEqual(events[1].content.find(p => p.type === 'toolCall'), { type: 'toolCall', id: '1', name: 'read', arguments: tool.args });
  assert.equal(events[2].toolCallId, '1');
  assert.equal(events[2].content[0].text, 'ok');
  assert.doesNotMatch(JSON.stringify(events), /private/);
  if (name === 'OpenCode export') assert.equal(summarize(events).costUsd, 2);
});

test('output-only logs need the original user prompt', () => {
  assert.throws(() => read([{ type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }]), /user request/);
});

test('original prompt can accompany a native output-only export without duplicating an existing prompt', () => {
  const output = jsonl([{ type: 'thread.started' }, { type: 'item.completed', item: { type: 'agent_message', text: 'Done' } }]);
  assert.deepEqual(publicTrace(output, 'Build').map(e => e.content[0].text), ['Build', 'Done']);
  assert.equal(publicTrace(jsonl([prompt, reply]), 'Duplicate').length, 2);
});

test('Anthropic usage and epoch seconds normalize without exposing reasoning', () => {
  const events = read([prompt, { ...reply, model: 'example', created_at: 1767323045,
    usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 7, cache_creation_input_tokens: 8 } }]);
  const summary = summarize(events, { costUsd: 0.25 });
  assert.equal(summary.endedAt, '2026-01-02T03:04:05.000Z');
  assert.deepEqual([summary.inputTokens, summary.outputTokens, summary.cacheRead, summary.cacheWrite], [100, 50, 7, 8]);
});
