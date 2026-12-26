# BrowserPair examples

Small integration examples for [BrowserPair](https://browserpair.com/), connecting AI agents to the user's existing Chrome browser through scoped Remote MCP and REST.

## Choose a path

| Example | What it demonstrates |
| --- | --- |
| [ChatGPT plugin](https://chatgpt.com/plugins/plugin_asdk_app_6ac5859a310c8191b959b4cfd69b2668) | Connect BrowserPair directly in ChatGPT; no custom MCP setup or agent key |
| [REST starter](rest.mjs) | Discover browsers, create one bounded task, inspect state, navigate and verify or cancel |
| [MCP connection recipe](#connect-an-mcp-client) | Connect your existing AI app and follow the durable task lifecycle |

These examples use the [published REST contract](https://docs.browserpair.com/rest-api). They are integration starters, not a full autonomous agent or an SDK.

## Prerequisites

- Pair the [Chrome extension](https://chromewebstore.google.com/detail/agdomhjeahcbelohnmjmbldeldclnoof) in the [BrowserPair app](https://app.browserpair.com/).
- For the REST starter, create an agent key scoped to the intended browser. ChatGPT's published plugin and other supported OAuth connections do not need a copied agent key. Neither mode imposes a BrowserPair website allowlist or a mode-specific capability list. Actual MCP tools depend on the connection; Chrome protected pages, host permissions, managed policy, browser scope and task intent still apply. Initial domains describe the task.
- Install Node.js 20 or later for the REST starter and its offline checks.

Keep the agent key in your local environment. Never commit it, put it in a URL or paste it into an Issue. Your browser-device credential is different from an agent key.

## REST starter

Clone this repository and run commands from its root. No package installation is needed.

Read the key locally without placing its value in shell history:

```bash
read -rsp 'BrowserPair agent key: ' BROWSERPAIR_AGENT_KEY
printf '\n'
export BROWSERPAIR_AGENT_KEY
node rest.mjs list
```

Copy an authorized online browser ID from the response, then prepare a task:

```bash
export BROWSERPAIR_BROWSER_ID='replace-with-your-browser-id'
export BROWSERPAIR_IDEMPOTENCY_KEY="example-heading-$(date +%s)"
node rest.mjs create --dry-run
node rest.mjs create
```

The create command starts a bounded task to read example.com’s visible heading. It does not complete the task by itself. A task can already have an initial page after acceptance (the single-host MCP flow may open it), so inspect current state before sending a navigation. The example uses a zero side-effect budget: navigation and read-only checks are allowed, but page-changing input such as clicks, fills, select and key presses are not. One accepted browser task normally costs one credit; a task cancelled or blocked before any page action does not consume a monthly credit (see the [changelog](https://browserpair.com/changelog/)). Use a fresh idempotency key for a new task; reuse the same key with the identical request only if a creation response was lost.

Inspect using the task ID returned by the service:

```bash
export BROWSERPAIR_TASK_ID='replace-with-returned-task-id'
node rest.mjs state
node rest.mjs observe --dry-run
node rest.mjs observe
node rest.mjs state
```

If the task has no example.com page yet and current state allows an action, copy its latest `interactionGeneration` (never use an old or fabricated generation) and send the fixed navigation:

```bash
export BROWSERPAIR_INTERACTION_GENERATION='replace-with-current-positive-integer'
node rest.mjs navigate --dry-run
node rest.mjs navigate
node rest.mjs state
```

Wait for the action to settle. If the latest observation actually contains the visible heading **Example Domain**, copy its **new current generation** and finish with an explicit text criterion:

```bash
export BROWSERPAIR_INTERACTION_GENERATION='replace-with-current-positive-integer'
node rest.mjs done --dry-run
node rest.mjs done
node rest.mjs state
```

Only run `done` after inspecting evidence. Check the returned outcome/verification state; `needs_review` is not proof of success. Stop on an uncertain effect; inspect state, obtain fresh observation and resolve the effect instead of repeating it. These small examples deliberately do not automate that recovery.

If you cannot safely continue, cancel rather than claim success; cancellation leaves task-created tabs open and does not undo website changes:

```bash
node rest.mjs cancel
```

When finished (successful or cancelled), remove the key from the shell environment:

```bash
unset BROWSERPAIR_AGENT_KEY
```

State responses can include private page observations. Inspect them locally and redact before sharing.

The starter intentionally supports only the fixed example.com navigation and heading proof; it does not send arbitrary click or form actions. A full agent must use current observations, matching interaction generations, user approvals and effect resolution. See [REST](https://docs.browserpair.com/rest-api) and [task semantics](https://docs.browserpair.com/task-semantics).

## Connect an MCP client

For ChatGPT, open the [published BrowserPair plugin](https://chatgpt.com/plugins/plugin_asdk_app_6ac5859a310c8191b959b4cfd69b2668), choose **Connect**, and authorize the intended Chrome browser. The plugin uses OAuth; you do not need ChatGPT Developer mode or a manually configured MCP server for this route.

For Claude and other supported MCP clients, use the remote server URL:

```text
https://mcp.browserpair.com/mcp
```

The root URL `https://mcp.browserpair.com` is also supported. Use the same resource URL for OAuth discovery and MCP requests.

For clients supporting BrowserPair's OAuth flow, add the server in that client's connector settings and review the consent screen. For agent-key clients, use a Bearer agent key as documented in the [MCP reference](https://docs.browserpair.com/remote-mcp). Client configuration formats differ; do not assume a universal JSON configuration. Direct JSON-RPC requests use `Content-Type: application/json` and `Accept: application/json, text/event-stream`; initialize and use the negotiated protocol version.

The external agent should:

1. Discover an authorized online browser.
2. Start a task with a goal and initial domains; supply a stable idempotency key for creation retries. Capability hints do not restrict tool access, and initial domains are starting sites, not an account-wide allowlist.
3. Read current task state and observations.
4. Perform a bounded next step from the current page evidence. If a repeatable workflow warrants it, optionally search or read an available Skill; normal tasks require no Skill lookup.
5. Pause for required user input and resolve uncertain effects from fresh page evidence via `task_resolve_effect` or the agent-key `task_respond` action `resolve_effect`; never repeat uncertain steps automatically.
6. Verify the outcome using explicit current-page criteria, then finish or report blocked/unproven. Treat a `needs_review` receipt as unverified, not completed. Use the tools advertised for your connection; never invent an action.

If a task cannot safely continue, stop it rather than replaying an uncertain action. Cancellation does not undo website changes or prove whether an uncertain action executed. Task-created tabs stay open by default; keeping tabs is useful for manual review. A user-owned tab is never closed by task cleanup. The REST starter explicitly sends `tabs: keep` when cancelling.

A new task normally costs one credit when accepted by the browser. Tasks cancelled or blocked before any page action occurs do not consume a monthly credit (see the [changelog](https://browserpair.com/changelog/)). Use the same idempotency key and identical request after a lost creation response. Individual browser actions are not separately charged by BrowserPair. Check [pricing](https://browserpair.com/pricing/) and account usage before starting a new task.

## Verification and limitations

The code is designed for dry-run inspection without a credential. Run the offline regression checks with `node --test` (no network, credentials, or task credits). Live behavior still depends on your account, key scope, browser connection and current service contract. A task being accepted is not evidence that its goal has completed.

Do not use these examples to bypass user approval or expand task authority. Contributions should be small, dependency-light and include reproducible verification steps.

[Product hub](https://github.com/BrowserPair/browserpair) · [Documentation](https://docs.browserpair.com/) · [Skills](https://github.com/BrowserPair/skills)

## MCP request shapes

Call `tools/list` first: OAuth apps receive named actions; agent keys receive lifecycle tools and `task_respond`, with WebMCP tools where offered. ChatGPT does not expose WebMCP pass-through or the batch tool. The `user_step` operation is managed Agent Model only, not an external MCP action. Use the advertised handoff path for sensitive user steps. For example, the `tools/call` parameters to create a task are:

```json
{"name":"browser_run","arguments":{"browser_id":"brw_example","goal":"Read example.com's heading","allowed_domains":["example.com"],"idempotency_key":"example-heading-001","max_side_effects":0}}
```

A task is not an autonomous run. For a single initial public host, MCP may open the initial page automatically if the browser is online and no page is selected. Read `task_state` using `{"task_id":"tsk_example"}`, then use its current generation. Only navigate if needed; OAuth navigation uses:

```json
{"name":"task_navigate","arguments":{"task_id":"tsk_example","interaction_generation":3,"url":"https://example.com"}}
```

An agent key uses the equivalent:

```json
{"name":"task_respond","arguments":{"task_id":"tsk_example","interaction_generation":3,"action":{"kind":"navigate","url":"https://example.com"}}}
```

Both surfaces can query delivered observations:

```json
{"name":"task_find","arguments":{"task_id":"tsk_example","interaction_generation":4,"query":"Example Domain"}}
```

```json
{"name":"task_extract","arguments":{"task_id":"tsk_example","interaction_generation":4}}
```

Generations above are illustrative; replace them with current state. A read-only `task_find` or unscoped `task_extract` may answer from a newer delivered view and report `newer_view`; an extraction with a ref and any page action still require current evidence. Full-document interactive refs include offscreen controls (`in_viewport`). `task_find` searches captured full-page text; `task_extract` reads captured lists/tables. Reads are bounded and redacted; missing data is not proof of absence.

REST responses use `interactionGeneration`; OAuth and agent-key MCP arguments use `interaction_generation`. After the heading is observed, finish through the advertised OAuth tool (illustrative generation):

```json
{"name":"task_done","arguments":{"task_id":"tsk_example","interaction_generation":4,"summary":"Read the visible Example Domain heading","tabs":"keep","expectedOutcome":{"criteria":[{"kind":"text_contains","value":"Example Domain"}]}}}
```

The agent-key equivalent wraps the action (including `kind: done`) in `task_respond`:

```json
{"name":"task_respond","arguments":{"task_id":"tsk_example","interaction_generation":4,"action":{"kind":"done","summary":"Read the visible Example Domain heading","tabs":"keep","expectedOutcome":{"criteria":[{"kind":"text_contains","value":"Example Domain"}]}}}}
```

REST sends the equivalent `/respond` body as `{"interactionGeneration":4,"action":{"kind":"done","summary":"Read the visible Example Domain heading","tabs":"keep","expectedOutcome":{"criteria":[{"kind":"text_contains","value":"Example Domain"}]}}}`. Inspect the result and criteria; a successful request is not sufficient proof by itself.

Reuse an explicit MCP `idempotency_key` only for identical creation retries; request IDs alone do not deduplicate tasks. Capability hints are not per-tool permission switches. Standard asks only before payments/purchases, sign-in and account/security changes, deleting, sending/publishing and passwords/secrets. Uploads and downloads are enabled by default under separate account file controls, and selecting a local file remains a user action. Developer adds no mode confirmations; immutable task confirmations, Chrome host access and manual inputs still apply. Resolve uncertain effects from fresh observations and never replay them.

External MCP and REST observation APIs do not disclose protected categories, even in Developer mode. The agent can optionally report a reproducible product issue through `send_feedback` if it is advertised; include only a short redacted summary and never private page text or credentials. Complete required sensitive user steps in Chrome. See [Sensitive access](https://docs.browserpair.com/sensitive-access).
