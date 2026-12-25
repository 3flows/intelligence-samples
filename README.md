# 3flows Intelligence Samples

Runnable samples for [`@3flows/intelligence`](https://github.com/3flows/intelligence), which builds on the
[3flows Platform](https://github.com/3flows/platform). The samples back the tutorial in the
[intelligence documentation](https://3flows.github.io/intelligence-docs/).

## Support desk

The support desk of Velo, a small bike shop, in ten parts. Every step continues from the one before it.
All steps run on `@3flows/intelligence@0.10.1` (with `@3flows/platform@0.10.1`). The steps for 0.9.8 are on the branch `0.9`.

| Step | Concept |
|---|---|
| **Part 1: Build it** | |
| [01-intelligent-service](support-desk/steps/01-intelligent-service) | `IntelligenceService`, `trigger.context.inference()`, `ais` |
| [02-anatomy-of-a-call](support-desk/steps/02-anatomy-of-a-call) | Instructions, input, question; immutable chains |
| [03-prompts-as-configuration](support-desk/steps/03-prompts-as-configuration) | `prompts`: named, versioned, with variables |
| [04-swap-and-test](support-desk/steps/04-swap-and-test) | Another provider, a local model, and tests without a model |
| **Part 2: Understand it** | |
| [05-choose](support-desk/steps/05-choose) | `choice().oneOf()`, `.manyOf()` |
| [06-judge](support-desk/steps/06-judge) | `check()`, `score()` |
| [07-extract](support-desk/steps/07-extract) | `extract().schema()` |
| [08-meaning-and-action](support-desk/steps/08-meaning-and-action) | Business rules in code, fed by decisions |
| **Part 3: Talk and act** | |
| [09-remember](support-desk/steps/09-remember) | The chat as the app's record: `chat().messages()`, `History.window` |
| [10-stream](support-desk/steps/10-stream) | `stream()` over HTTP: `InferenceStream`, `toReadable()`, `onSettled()` |
| [11-act](support-desk/steps/11-act) | Tools, scoped to the customer |
| **Part 4: Know things** | |
| [12-documents-as-context](support-desk/steps/12-documents-as-context) | Files from `blobs` with `withBlob()` |
| [13-embeddings](support-desk/steps/13-embeddings) | `embedding()` and the platform's `vectors` |
| [14-rag](support-desk/steps/14-rag) | Retrieval-augmented generation with sources |
| [15-rerank](support-desk/steps/15-rerank) | `reranker()` |
| **Part 5: Prove it** | |
| [16-measure](support-desk/steps/16-measure) | An evaluation set and `yarn eval:16` |
| [17-improve-with-evidence](support-desk/steps/17-improve-with-evidence) | Targeted changes, compared with the baseline |
| [18-judge-the-answers](support-desk/steps/18-judge-the-answers) | The model as judge: grounded, tone |
| **Part 6: Guard it** | |
| [19-guard-the-input](support-desk/steps/19-guard-the-input) | `moderation()`, policy checks, hand-over |
| [20-guard-the-output](support-desk/steps/20-guard-the-output) | Review every reply before it's sent |
| [21-humans-in-the-loop](support-desk/steps/21-humans-in-the-loop) | Confidence gates, corrections as evaluation cases |
| **Part 7: Run it** | |
| [22-model-per-job](support-desk/steps/22-model-per-job) | Several `ais`, `.model()`, an evaluation decides |
| [23-dont-block](support-desk/steps/23-dont-block) | `mq`, retries, failure as a state |
| [24-see-what-it-did](support-desk/steps/24-see-what-it-did) | The `IntelligenceTrace` domain, `.metadata()`, tracers |
| [25-going-live](support-desk/steps/25-going-live) | Production YAML, strict validation, a parity test, retention |
| **Part 8: Give it a role** | |
| [26-a-chatbot](support-desk/steps/26-a-chatbot) | `chatbots`: a public help chat with sessions, and `tool(...)` handlers |
| [27-who-a-turn-is-for](support-desk/steps/27-who-a-turn-is-for) | Who a turn is for: a signed-in channel, the principal of a turn, a skill that follows the person |
| [28-in-slack-and-by-voice](support-desk/steps/28-in-slack-and-by-voice) | A connector channel (Slack), principals from a channel, a skill by role and place, transcription and speech |
| [29-tasks](support-desk/steps/29-tasks) | The skill `tasks`: work a chatbot does on its own for the person, with progress, reported back where it was asked |
| [30-rehearse-before-release](support-desk/steps/30-rehearse-before-release) | Rehearsals: cases of conversations against the chatbot, by code and by the judge, two models compared; turn facts and the judge |
| [31-skills-and-agents](support-desk/steps/31-skills-and-agents) | `skills` and `agents`: a case researcher that prepares a brief |
| [32-workflows](support-desk/steps/32-workflows) | `workflow(...)`: the intake of a ticket, with a retry, a branch and a report |
| **Part 9: Grow it** | |
| [33-agents-together](support-desk/steps/33-agents-together) | `peers`, delegation, agent cards and discovery |
| [34-confirm-before-acting](support-desk/steps/34-confirm-before-acting) | `requiresConfirmation`: a run that waits, `resume` and `stop` |
| [35-skills-in-their-own-process](support-desk/steps/35-skills-in-their-own-process) | A skill group: skills described at runtime (`skillSources`), tools in another process with the turn signed along (`turns`) |
| [36-a-console](support-desk/steps/36-a-console) | An agent over AG-UI, UI tools, tools over MCP |
| [37-many-at-once](support-desk/steps/37-many-at-once) | `collection(...)`: concurrency, retries, a result per item |
| **Part 10: Govern it** | |
| [38-one-gateway](support-desk/steps/38-one-gateway) | An AI gateway: aliases, fallback, prices, records; the desk's AIs as gateway clients |
| [39-budgets-and-policy](support-desk/steps/39-budgets-and-policy) | A Cedar policy before every request, constraints, budgets that downgrade or refuse |
| [40-a-record-of-every-call](support-desk/steps/40-a-record-of-every-call) | Redacted records with retention, an append-only journal, `redact` and `audit` obligations |

**Tests need no model and no key.** Every step's test runs the step's real YAML with every AI replaced by a scripted
provider ([`_shared/scripted-ai.ts`](support-desk/steps/_shared/scripted-ai.ts), [`_shared/offline.ts`](support-desk/steps/_shared/offline.ts)).
All platform providers are `memory`, so no database, broker or vector store is needed either.

**Running a step** talks to a real model: OpenAI by default (`OPENAI_API_KEY`), a Jina reranker from step 15 (`JINA_API_KEY`).
Or a [local model](https://3flows.github.io/intelligence-docs/docs/guides/local-models): `yarn step:04:local` runs on LM Studio.

**Evaluations** (Part 5) run a step against a real model and count how often it agrees with the team:

```sh
OPENAI_API_KEY=<key> yarn eval:16                      # triage, 30 tickets
LOCAL_MODEL=qwen/qwen3-coder-next yarn eval:17         # after the improvements, compared with step 16
LOCAL_MODEL=qwen/qwen3-coder-next yarn eval:18         # answers: retrieval, grounded, tone
OPENAI_API_KEY=<key> yarn rehearse:30                  # the team's assistant: its model and a cheaper one, side by side
```

`LOCAL_MODEL` runs every chat AI in LM Studio; see [`_shared/real.ts`](support-desk/steps/_shared/real.ts).

## Start your own project

[`starter/`](starter) is an empty project: `package.json`, `tsconfig.json`, `.yarnrc.yml`, one HTTP server, one model and a test.
Copy it, or follow the [setup page](https://3flows.github.io/intelligence-docs/docs/tutorial/setup) of the tutorial.

## Run

You need Node.js 24+, Corepack (it ships with Node.js) and access to the 3flows repositories on GitHub.
Intelligence and the platform come from GitHub Packages, which needs a GitHub token with `read:packages`.
Both are pinned to exact versions: Intelligence names the exact Platform version it needs, and there must be only one Platform in `node_modules`.

```sh
corepack enable
export NPM_REPOSITORY_GH_TOKEN=<a GitHub token with read:packages>
git clone https://github.com/3flows/intelligence-samples.git
cd intelligence-samples/support-desk
yarn install
yarn test                 # every step, offline
export OPENAI_API_KEY=<your key>
yarn step:01              # a single step, with a real model
```

To move to a newer build, change both versions in `package.json` together: the Platform version is the one in the `dependencies` of that Intelligence build.
