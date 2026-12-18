# Step 39 – Budgets and policy

The gateway asks a **Cedar policy** ([`policies/gateway.cedar`](policies/gateway.cedar)) before every request: an alias is used only where a permit allows it, and a permit's constraints shape the request (`maxOutputTokens`, `allowTools`, `maxReasoningEffort`, `allowedReasoningOutputs`). What isn't permitted is denied (`GATEWAY_POLICY_DENIED`), and so is an alias that doesn't exist. **Budgets** count what is spent: `smart-day` downgrades replies to `mini` once a day's limit is reached; `velo-month` refuses everything beyond its limit (429, with `Retry-After`).

```sh
node --test dist/steps/39-budgets-and-policy/step.test.js
OPENAI_API_KEY=… ANTHROPIC_API_KEY=… JINA_API_KEY=… yarn gateway:39
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/budgets-and-policy
