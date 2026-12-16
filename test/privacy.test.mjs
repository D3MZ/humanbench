import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, redact } from '../privacy.mjs';
import { publicTrace } from '../build.mjs';

test('redacts local identities and session directories without exposing the project', () => {
  const input = String.raw`/Users/alice/Coding/private-repo/src /home/alice/log C:\Users\alice\file
--Users-alice-Work-private repo--/2026-12-15T01-02-03-000Z_00000000-1111-2222-3333-444444444444.jsonl
/private/var/folders/ab/unique/T/example -rw-r--r--@ 1 alice staff 234`;
  const result = redact(input);
  assert.doesNotMatch(result, /alice|private|unique|staff|444444/);
  assert.match(result, /project\/src/);
  assert.equal(redact(result), result);
});

test('cleans nested arguments, keys, credentials and tool results; preserves links', () => {
  const result = publicTrace(JSON.stringify([
    {role:'user', content:'hello alice@corp.com'},
    {role:'assistant', content:[{type:'toolCall', id:'call-1', name:'read', arguments:{'/Users/alice/log': {apiKey:'sensitive'}}}]},
    {role:'toolResult', toolCallId:'call-1', content:'Authorization: Bearer sensitive123456789'}
  ]));
  assert.doesNotMatch(JSON.stringify(result), /alice|sensitive/);
  assert.equal(result[1].content[0].id, result[2].toolCallId);
  assert.deepEqual(clean(result), result);
});
