const list = value => value == null ? [] : Array.isArray(value) ? value : [value];
const user = content => ({ role: 'user', content });
const assistant = content => ({ role: 'assistant', content });
const result = (id, name, content, isError) => ({ role: 'tool', toolCallId: id, name, content, isError });
const call = (id, name, args) => ({ type: 'toolCall', id, name, arguments: args });

function aider(text) {
  const rows = [];
  let fence;
  for (const line of text.split(/\r?\n/)) {
    if (!fence && /^#### /.test(line)) {
      rows.push(user(line.slice(5).trimEnd()));
      continue;
    }
    if (!rows.length || (!fence && /^(> |# aider chat started|\s*$)/i.test(line))) continue;
    if (rows.at(-1).role === 'user') rows.push(assistant(''));
    const delimiter = line.match(/^(`{3,}|~{3,})/)?.[1];
    if (delimiter) fence = fence === delimiter ? undefined : fence ?? delimiter;
    rows.at(-1).content += line + '\n';
  }
  return rows;
}

function unpack(doc) {
  if (doc.mapping && doc.current_node) {
    const branch = [];
    const seen = new Set();
    for (let id = doc.current_node; doc.mapping[id] && !seen.has(id); id = doc.mapping[id].parent) {
      seen.add(id);
      const msg = doc.mapping[id].message;
      if (!msg || msg.metadata?.is_visually_hidden_from_conversation || msg.content?.content_type !== 'text') continue;
      branch.push({ role: msg.author?.role, content: msg.content.parts, timestamp: msg.create_time, model: msg.metadata?.model_slug });
    }
    return branch.reverse();
  }
  if (Array.isArray(doc.requests)) return doc.requests.flatMap(request => {
    const response = list(request.response).flatMap(part => {
      if (typeof part === 'string') return [part];
      if (part?.kind && part.kind !== 'markdownContent') return [];
      return list(part?.value?.value ?? part?.value).filter(text => typeof text === 'string');
    });
    return [{ ...user(request.message?.text ?? request.message), timestamp: request.timestamp },
      { ...assistant(response), model: request.modelId }];
  });
  if (Array.isArray(doc)) return doc;
  if (doc.role || doc.type === 'response_item') return [doc];
  const rows = doc.messages ?? doc.events ?? doc.trace ?? doc.turns ?? doc.conversation ??
    doc.history ?? doc.contents ?? doc.trajectory ?? doc.output ?? doc.steps ?? doc.session?.messages;
  if (rows?.messages) return rows.messages;
  if (!Array.isArray(rows)) return [doc];
  const input = doc.prompt ?? doc.input;
  return [...(typeof input === 'string' ? [user(input)] : Array.isArray(input) ? input : []), ...rows];
}

function recording(rows) {
  const records = new Map();
  for (const row of rows) {
    if (row.$set?.messages) {
      records.clear();
      for (const msg of row.$set.messages) records.set(msg.id, msg);
    } else if (row.$rewindTo != null) {
      const ids = [...records.keys()];
      for (const id of ids.slice(Math.max(0, ids.indexOf(row.$rewindTo)))) records.delete(id);
    } else if (row.$patch) {
      const patch = row.$patch;
      for (const update of patch.updates ?? [patch]) {
        const msg = records.get(update.id);
        if (!msg) continue;
        if (update.content != null) msg.content = update.content;
        for (const tool of update.toolCalls ?? []) {
          const original = msg.toolCalls?.find(item => item.id === tool.id);
          if (original) original.result = tool.result;
        }
      }
      for (const id of patch.removeIds ?? []) records.delete(id);
      for (const id of patch.orderIds ?? []) {
        const msg = records.get(id);
        if (records.delete(id)) records.set(id, msg);
      }
    } else if (row.id) records.set(row.id, row);
  }
  return [...records.values()];
}

function* openCode({ info, parts }) {
  const content = [], outputs = [];
  for (const part of parts) {
    if (part.ignored || part.synthetic) continue;
    if (part.type === 'text' || part.type === 'file') content.push(part);
    if (part.type !== 'tool') continue;
    const { input, output, error } = part.state;
    content.push(call(part.callID, part.tool, input));
    if (output != null || error != null) outputs.push(result(part.callID, part.tool, output ?? error, error != null));
  }
  const tokens = info.tokens;
  const timestamp = info.time?.completed ?? info.time?.created;
  yield { role: info.role, content, timestamp, model: info.modelID, provider: info.providerID,
    usage: { input: tokens?.input, output: tokens?.output, cacheRead: tokens?.cache?.read,
      cacheWrite: tokens?.cache?.write, cost: { total: info.cost } } };
  for (const output of outputs) yield { ...output, timestamp };
}

function* normalize(row) {
  if (!row || typeof row !== 'object' || ['analysis', 'reasoning'].includes(row.channel)) return;
  if (row.type === 'user.message' || row.type === 'assistant.message') {
    yield { role: row.type.split('.')[0], content: row.data.content, timestamp: row.timestamp, model: row.data.model };
    return;
  }
  if (row.type === 'tool.execution_start') {
    const { toolCallId, toolName, arguments: args } = row.data;
    yield { ...assistant([call(toolCallId, toolName, args)]), timestamp: row.timestamp };
    return;
  }
  if (row.type === 'tool.execution_complete') {
    const data = row.data;
    yield { ...result(data.toolCallId, data.toolName, data.result?.content ?? data.error?.message, data.success === false), timestamp: row.timestamp };
    return;
  }
  if (row.data && ['human', 'ai', 'tool', 'system'].includes(row.type)) {
    yield { role: row.type, content: row.data.content, tool_calls: row.data.tool_calls,
      tool_call_id: row.data.tool_call_id, usage: row.data.usage_metadata, model: row.data.response_metadata?.model_name };
    return;
  }
  if (row.part?.type === 'tool' && row.type === 'tool_use') {
    return yield* openCode({ info: { role: 'assistant', time: { completed: row.timestamp } }, parts: [row.part] });
  }
  if (row.type === 'text' && row.part?.type === 'text') {
    yield { ...assistant(row.part.text), timestamp: row.timestamp };
    return;
  }
  if (row.info?.role && Array.isArray(row.parts)) return yield* openCode(row);
  if (row.type === 'gemini') {
    const tools = row.toolCalls ?? [];
    yield { ...assistant([...list(row.content), ...tools.map(t => call(t.id, t.name, t.args))]),
      timestamp: row.timestamp, usage: row.tokens, model: row.model };
    for (const tool of tools) if (tool.result != null) {
      const parts = list(tool.result).map(p => p?.functionResponse ? JSON.stringify(p.functionResponse.response) : p);
      yield { ...result(tool.id, tool.name, parts, tool.status === 'error'), timestamp: tool.timestamp };
    }
    return;
  }
  if (row.type === 'tool_call' && row.tool_call) {
    if (row.subtype === 'started') return;
    const [name, value] = Object.entries(row.tool_call)[0];
    yield { ...assistant([call(row.call_id, name, value.args)]), timestamp: row.timestamp };
    if (value.result != null) yield result(row.call_id, name, value.result);
    return;
  }
  if (row.type === 'tool_use' && row.tool_name) {
    yield { ...assistant([call(row.tool_id, row.tool_name, row.parameters)]), timestamp: row.timestamp };
    return;
  }
  if (row.type === 'tool_result' && row.tool_id) {
    yield { ...result(row.tool_id, row.tool_name, row.output ?? row.error, row.status === 'error'), timestamp: row.timestamp };
    return;
  }
  if (row.type === 'event_msg') return;
  if (row.type === 'message' && row.role && row.delta && row.content === '') return;
  if (row.type === 'response.completed' && Array.isArray(row.response?.output)) {
    yield* row.response.output;
    return;
  }
  if (row.type === 'response.output_item.done') {
    yield row.item;
    return;
  }
  if (row.type === 'turn_context' && row.payload?.model) {
    yield { type: 'model_change', modelId: row.payload.model, timestamp: row.timestamp };
    return;
  }
  if (row.action === 'message' && ['user','agent'].includes(row.source)) {
    yield { role: row.source, content: row.args?.content, timestamp: row.timestamp };
    return;
  }
  if (row.action && row.source === 'agent' && row.args) {
    const { thought, ...args } = row.args;
    yield { ...assistant([call(row.id, row.action, args)]), timestamp: row.timestamp };
    return;
  }
  if (row.observation && row.content != null) {
    yield { ...result(row.cause, row.observation, row.content), timestamp: row.timestamp };
    return;
  }
  if (row.role && Array.isArray(row.content)) {
    const content = [], outputs = [];
    for (const part of row.content) {
      if (part?.type === 'toolRequest') {
        const tool = part.toolCall?.value ?? part.toolCall;
        if (tool?.name) content.push(call(part.id, tool.name, tool.arguments));
      } else if (part?.type === 'toolResponse') {
        outputs.push(result(part.id, part.toolName, part.toolResult?.value ?? part.toolResult));
      } else content.push(part);
    }
    if (outputs.length || row.content.some(part => part?.type === 'toolRequest')) {
      if (content.length) yield { ...row, content };
      yield* outputs;
      return;
    }
  }
  yield row;
}

export function* records(text) {
  const input = text.trim();
  let rows;
  if (/^# aider chat started|^#### /i.test(input)) rows = aider(input);
  else {
    let doc;
    try { doc = JSON.parse(input); } catch {}
    rows = doc ? unpack(doc) : input.split(/\r?\n/).flatMap((line, i) => {
      if (!line.trim()) return [];
      try { return [JSON.parse(line)]; }
      catch { throw new Error(`Invalid JSONL on line ${i + 1}`); }
    });
  }
  if (rows.some(row => row?.$patch || row?.$set || row?.$rewindTo)) rows = recording(rows);
  const hasResponses = rows.some(row => row?.type === 'response_item');
  const completed = rows.some(row => row?.type === 'response.completed' && row.response?.output);
  for (const row of rows) {
    if (completed && row?.type === 'response.output_item.done') continue;
    if (!hasResponses && row?.type === 'event_msg' && ['user_message', 'agent_message'].includes(row.payload?.type)) {
      yield { type: row.payload.type, content: row.payload.message, timestamp: row.timestamp };
    } else yield* normalize(row);
  }
}
