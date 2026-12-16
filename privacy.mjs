// Apply to decoded strings, including nested tool arguments and console output.
export function redact(text) {
  return text
    .replace(/--(?:Users|home)-[^/\\\r\n"']{1,512}?--/gi, '--home-user--')
    .replace(/(?:[a-z]:)?(?:\/+|\\+|%2f|%5c)(?:Users|home)(?:\/+|\\+|%2f|%5c)(?:[\p{L}\p{N}_.@+-]|%20)+/giu, '/home/user')
    .replace(/\/home\/user\/(?:Coding|Work|Documents|Downloads)\/[^/\s"'`\\]+/g, '/home/user/project')
    .replace(/(?:\/private)?\/var\/folders\/\w{2}\/[\w-]+/g, '/tmp')
    .replace(/\/private\/tmp\/[^/\s]+(?=\/app\/node_modules\/)/g, '/tmp/project')
    .replace(/(Logged in to github\.com account )\S+/gi, '$1[user]')
    .replace(/[\w.-]+-audit-chrome\.[\w-]+/g, '[profile]')
    .replace(/(\d{4}-\d\d-\d\dT[\d-]+Z_)[\da-f-]{8,36}/gi, '$1[uuid]')
    .replace(/(PI_SESSION_ID=|Started worker |["']version["']:\s*\d+,\s*["']id["']:\s*["']|(?=[\da-f-]{36}\.jsonl))[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}/gi, '$1[uuid]')
    .replace(/([dlsbcp-][rwxstST-]{9}[@+.]?\s+\d+\s+)\S+\s+\S+(?=\s+\d+)/g, '$1user group')
    .replace(/-----BEGIN ([A-Z ]*PRIVATE KEY)-----[\s\S]*?-----END \1-----/g, '[redacted]')
    .replace(/\b(?:github_pat_|gh[pousr]_|sk-|hf_|xox[baprs]-|AKIA|ASIA)[\w-]{16,}/g, '[redacted]')
    .replace(/(\b(?:bearer|Authorization:\s*Basic)\s+)[\w.+/=-]{12,}/gi, '$1[redacted]')
    .replace(/((?<!next)(?:\b|_)(?:api[_-]?key|password|passwd|secret|token|access_token|client_secret)["']?\s*[:=]\s*["']?)[\w.+/~=-]{6,}/gi, '$1[redacted]')
    .replace(/(https?:\/\/)[^/\s@]+@/gi, '$1[redacted]@')
    .replace(/[\w.+-]+@[\w.-]+\.(?:com|org|net|edu|gov|dev|io|ai|me|[a-z]{2})\b/gi, '[email]');
}

export function clean(value) {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => {
      const secret = /^(?:api[_-]?key|password|authorization|access[_-]?token|client[_-]?secret|private[_-]?key)$/i.test(key);
      return [redact(key), secret ? '[redacted]' : clean(item)];
    }));
  }
  return value;
}
