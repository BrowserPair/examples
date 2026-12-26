// BrowserPair REST starter. Node.js 20+, no dependencies.

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const command = args.find((arg) => !arg.startsWith('--')) || 'list';
const origin = 'https://api.browserpair.com';
const token = process.env.BROWSERPAIR_AGENT_KEY?.trim();
const taskId = process.env.BROWSERPAIR_TASK_ID;
let path;
let method = 'GET';
let body;
const headers = { Accept: 'application/json' };

function required(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error('Set ' + name + ' before running this command.');
  return value;
}

try {
  if (command === 'list') {
    path = '/v1/browsers';
  } else if (command === 'create') {
    const browserId = required('BROWSERPAIR_BROWSER_ID');
    const idempotencyKey = required('BROWSERPAIR_IDEMPOTENCY_KEY');
    if (!/^[A-Za-z0-9._:-]{8,200}$/.test(idempotencyKey)) {
      throw new Error('Idempotency key must be 8-200 letters, digits, dots, underscores, colons or hyphens.');
    }
    path = '/v1/tasks';
    method = 'POST';
    headers['Idempotency-Key'] = idempotencyKey;
    body = {
      browserId,
      goal: 'Open https://example.com and report its visible heading. Do not submit forms or modify an account.',
      contract: {
        version: 1,
        domains: ['example.com'],
        capabilities: ['read', 'navigate'],
        confirmations: [],
        maxSideEffects: 0,
      },
    };
  } else if (['state', 'cancel', 'observe', 'navigate', 'done'].includes(command)) {
    if (!taskId?.trim()) throw new Error('Set BROWSERPAIR_TASK_ID.');
    path = '/v1/tasks/' + encodeURIComponent(taskId.trim());
    if (command === 'cancel' || command === 'observe') {
      path += '/' + command;
      method = 'POST';
      body = command === 'observe' ? { mode: 'lite', scope: 'full-page' } : { tabs: 'keep' };
    } else if (command === 'navigate' || command === 'done') {
      // Supply the latest generation from this task's state after inspecting it.
      // These two examples intentionally cannot click, fill or navigate elsewhere.
      const rawGeneration = required('BROWSERPAIR_INTERACTION_GENERATION');
      const interactionGeneration = Number(rawGeneration);
      if (!/^[1-9][0-9]*$/.test(rawGeneration) || !Number.isSafeInteger(interactionGeneration)) {
        throw new Error('BROWSERPAIR_INTERACTION_GENERATION must be a positive safe integer.');
      }
      path += '/respond';
      method = 'POST';
      body = {
        interactionGeneration,
        action: command === 'navigate'
          ? { kind: 'navigate', url: 'https://example.com/' }
          : {
              kind: 'done',
              summary: 'Example Domain heading was observed.',
              tabs: 'keep',
              expectedOutcome: { criteria: [{ kind: 'text_contains', value: 'Example Domain' }] },
            },
      };
    }
  } else {
    throw new Error('Use: node rest.mjs list|create|state|observe|navigate|done|cancel [--dry-run]');
  }
  if (body) headers['Content-Type'] = 'application/json';

  if (dryRun) {
    console.log(JSON.stringify({ dryRun: true, method, url: origin + path, headerNames: [...Object.keys(headers), 'Authorization'], body }, null, 2));
  } else {
    if (!token || !token.startsWith('bp_live_') || /\s/.test(token)) {
      throw new Error('Set BROWSERPAIR_AGENT_KEY to a scoped BrowserPair agent key (bp_live_…).');
    }
    headers.Authorization = 'Bearer ' + token;
    const response = await fetch(origin + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    });
    if (!response.ok) {
      throw new Error('BrowserPair returned HTTP ' + response.status + '. Inspect permissions and task state; do not blindly retry.');
    }
    const text = await response.text();
    // Task state can include private page content. Inspect locally; redact before sharing.
    console.log(text || 'Request completed without a response body.');
  }
} catch (error) {
  // Do not print request headers, credentials or raw server error bodies.
  const message = error instanceof Error ? error.message : 'Request failed.';
  console.error(token ? message.replaceAll(token, '[redacted]') : message);
  if (command === 'create' && !dryRun) {
    console.error('If creation may have reached the server, keep the same idempotency key and identical request. Do not create another key to retry.');
  }
  if (['navigate', 'done'].includes(command) && !dryRun) {
    console.error('Inspect current task state and fresh evidence; never replay an uncertain effect.');
  }
  process.exitCode = 1;
}
