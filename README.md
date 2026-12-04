# BrowserPair examples

Small integration examples for [BrowserPair](https://browserpair.com/), connecting AI agents to the user's existing Chrome browser through scoped Remote MCP and REST.

## Choose a path

| Example | What it demonstrates |
| --- | --- |
| [ChatGPT plugin](https://chatgpt.com/plugins/plugin_asdk_app_6ac5859a310c8191b959b4cfd69b2668) | Connect BrowserPair directly in ChatGPT; no custom MCP setup or agent key |
| [REST starter](rest.mjs) | Discover browsers, create one bounded task, inspect state and cancel |
| [MCP connection recipe](#connect-an-mcp-client) | Connect your existing AI app and follow the durable task lifecycle |

These examples use the [published REST contract](https://docs.browserpair.com/rest-api). They are integration starters, not a full autonomous agent or an SDK.

## Prerequisites

- Pair the [Chrome extension](https://chromewebstore.google.com/detail/agdomhjeahcbelohnmjmbldeldclnoof) in the [BrowserPair app](https://app.browserpair.com/).
- For the REST starter, create an agent key scoped to the intended browser. ChatGPT's published plugin and other supported OAuth connections do not need a copied agent key. Neither mode imposes a BrowserPair website allowlist or a mode-specific capability list. Actual MCP tools depend on the connection; Chrome protected pages, host permissions, managed policy, browser scope and task intent still apply. Initial domains describe the task.
- Install Node.js 20 or later for the REST starter.

Keep the agent key in your local environment. Never commit it, put it in a URL or paste it into an Issue. Your browser-device credential is different from an agent key.

## REST starter

Clone this repository and run commands from its root. No package installation is needed.

Read the key locally without placing its value in shell history:

```bash
read -rsp 'BrowserPair agent key: ' BROWSERPAIR_AGENT_KEY
export BROWSERPAIR_AGENT_KEY
node rest.mjs list
```

Copy an authorized online browser ID from the response, then prepare a task:

```bash
export BROWSERPAIR_BROWSER_ID='replace-with-your-browser-id'
export BROWSERPAIR_IDEMPOTENCY_KEY="example-title-$(date +%s)"
node rest.mjs create --dry-run
node rest.mjs create
```

The create command only starts a bounded task to read example.com's title; it does not implement the subsequent agent action loop. One accepted browser task uses one task credit. Use a fresh idempotency key for a new task; reuse the same key with the identical request if a creation response was lost.

Inspect or cancel using the task ID returned by the service:

```bash
export BROWSERPAIR_TASK_ID='replace-with-returned-task-id'
node rest.mjs state
node rest.mjs observe --dry-run
node rest.mjs observe
node rest.mjs state
node rest.mjs cancel
unset BROWSERPAIR_AGENT_KEY
```

State responses can include private page observations. Inspect them locally and redact before sharing.

The starter intentionally does not send arbitrary click or form actions. A full agent must use current observations, matching interaction generations, user approvals and effect resolution. See [REST](https://docs.browserpair.com/rest-api) and [task semantics](https://docs.browserpair.com/task-semantics).

## Connect an MCP client

For ChatGPT, open the [published BrowserPair plugin](https://chatgpt.com/plugins/plugin_asdk_app_6ac5859a310c8191b959b4cfd69b2668), choose **Connect**, and authorize the intended Chrome browser. The plugin uses OAuth; you do not need ChatGPT Developer mode or a manually configured MCP server for this route.

For Claude and other supported MCP clients, use the remote server URL:

```text
https://mcp.browserpair.com
```

For clients supporting BrowserPair's OAuth flow, add the server in that client's connector settings and review the consent screen. For agent-key clients, use a Bearer agent key as documented in the [MCP reference](https://docs.browserpair.com/remote-mcp). Client configuration formats differ; do not assume a universal JSON configuration.

The external agent should:

1. Discover an authorized online browser.
2. Start a task with a goal and initial domains; capability hints do not restrict tool access.
3. Read current task state and observations.
4. Perform a bounded next step from the current page evidence. If a repeatable workflow warrants it, optionally search or read an available Skill; normal tasks require no Skill lookup.
5. Pause for required user input and resolve uncertain effects from fresh page evidence; never repeat uncertain steps automatically.
6. Verify the outcome, then finish or report blocked. Use the tools advertised for your connection; never invent an action.

If a task cannot safely continue, stop it rather than replaying an uncertain action. Cancellation does not undo website changes or prove whether an uncertain action executed. Task-created tabs stay open by default; keeping tabs is useful for manual review. A user-owned tab is never closed by task cleanup. The REST starter explicitly sends `tabs: keep` when cancelling.

A task credit is consumed when the browser accepts a new task. Use the same idempotency key and identical request after a lost creation response. Individual browser actions are not separately charged by BrowserPair. Check [pricing](https://browserpair.com/pricing/) and account usage before starting a new task.

## Verification and limitations

The code is designed for dry-run inspection without a credential. Live behavior still depends on your account, key scope, browser connection and current service contract. A task being accepted is not evidence that its goal has completed.

Do not use these examples to bypass user approval or expand task authority. Contributions should be small, dependency-light and include reproducible verification steps.

[Product hub](https://github.com/BrowserPair/browserpair) · [Documentation](https://docs.browserpair.com/) · [Skills](https://github.com/BrowserPair/skills)

## MCP request shapes

Call `tools/list` first: OAuth apps receive named actions; agent keys receive lifecycle tools and `task_respond`, with WebMCP tools where offered. ChatGPT does not expose WebMCP pass-through or the batch tool. The individually named `task_user_step` is managed-model only. For example, the `tools/call` parameters to create a task are:

```json
{"name":"browser_run","arguments":{"browser_id":"brw_example","goal":"Read example.com's heading","allowed_domains":["example.com"],"idempotency_key":"example-heading-001","max_side_effects":0}}
```

Creation does not drive the page. Read `task_state` using `{"task_id":"tsk_example"}`, then use its current generation. OAuth navigation uses:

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

Generations above are illustrative; replace them with current state. Full-document interactive refs include offscreen controls (`in_viewport`). `task_find` searches captured full-page text; `task_extract` reads captured lists/tables. Reads are bounded and redacted; missing data is not proof of absence.

REST responses use `interactionGeneration`, and `/respond` takes `{"interactionGeneration":4,"action":{"kind":"done","summary":"Read heading","expectedOutcome":{"criteria":[{"kind":"text_contains","value":"Example Domain"}]}}}`. OAuth uses `task_done` with the same action fields plus `task_id` and `interaction_generation`; agent keys wrap `kind: done` in `task_respond`.

Reuse an explicit MCP `idempotency_key` only for identical creation retries; request IDs alone do not deduplicate tasks. Capability hints are not per-tool permission switches. Standard asks only before payments/purchases, sign-in and account/security changes, deleting, sending/publishing and passwords/secrets. Uploads and downloads are enabled by default under separate account file controls, and selecting a local file remains a user action. Developer adds no mode confirmations; immutable task confirmations, Chrome host access and manual inputs still apply. Resolve uncertain effects from fresh observations and never replay them.

External MCP and REST observation APIs do not disclose protected categories, even in Developer mode. Complete required sensitive user steps in Chrome. See [Sensitive access](https://docs.browserpair.com/sensitive-access).
