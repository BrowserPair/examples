import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./rest.mjs', import.meta.url));
const environment = {
  ...process.env,
  BROWSERPAIR_AGENT_KEY: 'bp_live_example_test_not_a_real_key',
  BROWSERPAIR_BROWSER_ID: 'brw_example',
  BROWSERPAIR_TASK_ID: 'tsk_example',
  BROWSERPAIR_IDEMPOTENCY_KEY: 'example-heading-001',
  BROWSERPAIR_INTERACTION_GENERATION: '4',
};
function run(command, extra = {}, flags = ['--dry-run'], mock) {
  // The optional fetch replacement allows tests of HTTP behavior without network I/O.
  // Never run the live command in a test without a replacement.
  assert.ok(flags.includes('--dry-run') || mock);
  const options = mock ? ['--import', 'data:text/javascript,' + encodeURIComponent(mock)] : [];
  return spawnSync(process.execPath, [...options, script, command, ...flags], {
    env: { ...environment, ...extra },
    encoding: 'utf8',
  });
}
function inspect(command, extra = {}) {
  const result = run(command, extra);
  assert.equal(result.status, 0, result.stderr);
  assert.ok(!result.stdout.includes(environment.BROWSERPAIR_AGENT_KEY));
  return JSON.parse(result.stdout);
}

test('discovery and task reads do not send a body', () => {
  for (const [command, path] of [['list', '/v1/browsers'], ['state', '/v1/tasks/tsk_example']]) {
    const request = inspect(command, { BROWSERPAIR_AGENT_KEY: '' });
    assert.equal(request.method, 'GET');
    assert.equal(request.url, 'https://api.browserpair.com' + path);
    assert.equal(request.body, undefined);
  }
});
test('creation is idempotent and uses a zero side-effect budget', () => {
  const request = inspect('create');
  assert.equal(request.method, 'POST');
  assert.equal(request.url, 'https://api.browserpair.com/v1/tasks');
  assert.ok(request.headerNames.includes('Idempotency-Key'));
  assert.equal(request.body.browserId, 'brw_example');
  assert.equal(request.body.contract.maxSideEffects, 0);
  assert.deepEqual(request.body.contract.domains, ['example.com']);
  assert.ok(request.body.goal.includes('visible heading'));
  assert.equal(run('create', { BROWSERPAIR_IDEMPOTENCY_KEY: 'bad' }).status, 1);
});
test('observation and cancellation have bounded bodies', () => {
  assert.deepEqual(inspect('observe').body, { mode: 'lite', scope: 'full-page' });
  assert.deepEqual(inspect('cancel').body, { tabs: 'keep' });
});
test('navigation and finish use the same respond route with explicit generation', () => {
  const nav = inspect('navigate');
  assert.equal(nav.url, 'https://api.browserpair.com/v1/tasks/tsk_example/respond');
  assert.deepEqual(nav.body, { interactionGeneration: 4, action: { kind: 'navigate', url: 'https://example.com/' } });
  const done = inspect('done', { BROWSERPAIR_INTERACTION_GENERATION: '5' });
  assert.equal(done.url, nav.url);
  assert.equal(done.body.interactionGeneration, 5);
  assert.equal(done.body.action.kind, 'done');
  assert.equal(done.body.action.tabs, 'keep');
  assert.deepEqual(done.body.action.expectedOutcome.criteria, [{ kind: 'text_contains', value: 'Example Domain' }]);
});
test('invalid generations and missing task IDs fail locally', () => {
  for (const bad of ['', '0', '-1', '1.5', '01', '9007199254740992', 'NaN']) {
    assert.equal(run('navigate', { BROWSERPAIR_INTERACTION_GENERATION: bad }).status, 1);
  }
  assert.equal(run('done', { BROWSERPAIR_TASK_ID: '' }).status, 1);
});
test('live create passes expected headers and body to mocked fetch without exposing the key', () => {
  const result = run('create', {}, [], `
    globalThis.fetch = async (url, opts) => {
      if (url !== 'https://api.browserpair.com/v1/tasks' ||
          opts.method !== 'POST' ||
          opts.redirect !== 'error' ||
          opts.headers.Authorization !== 'Bearer bp_live_example_test_not_a_real_key' ||
          opts.headers['Idempotency-Key'] !== 'example-heading-001' ||
          JSON.parse(opts.body).contract.maxSideEffects !== 0) throw Error('unexpected request');
      return new Response('{"status":"created"}', { status: 201 });
    };
  `);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), { status: 'created' });
  assert.ok(!result.stdout.includes(environment.BROWSERPAIR_AGENT_KEY));
});
test('HTTP failures and thrown errors never print credentials or retry', () => {
  const conflict = run('create', {}, [], `
    let calls = 0;
    globalThis.fetch = async () => {
      if (++calls !== 1) throw Error('unexpected retry');
      return new Response('private response body', { status: 409 });
    };
  `);
  assert.equal(conflict.status, 1);
  assert.match(conflict.stderr, /same idempotency key and identical request/);
  assert.doesNotMatch(conflict.stderr, /private response body/);
  const failed = run('navigate', {}, [], `
    globalThis.fetch = async () => { throw Error('transport failed bp_live_example_test_not_a_real_key'); };
  `);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /never replay an uncertain effect/);
  assert.ok(!failed.stderr.includes(environment.BROWSERPAIR_AGENT_KEY));
});
