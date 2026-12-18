# Step 38 – One gateway

Velo runs one **AI gateway** for all its applications ([`gateway.yml`](gateway.yml)): the provider keys are there, and only there. The desk's chat models, embeddings and reranker become **gateway clients** (`provider: gateway`): the names stay the jobs they were (`DEFAULT`, `triage`, …), and `model` is an alias of the gateway (`smart`, `fast`, `mini`, `reasoning`, `vectors`, `ranking`). The gateway picks the model of an alias, falls back to the next one when it fails (`smart`: OpenAI, then Anthropic), prices every request and records it. Moderation and voice still go to the provider directly: the gateway carries chat, embeddings and reranking.

```sh
node --test dist/steps/38-one-gateway/step.test.js   # the desk and the gateway in one process, every upstream scripted

OPENAI_API_KEY=… ANTHROPIC_API_KEY=… JINA_API_KEY=… yarn gateway:38   # the gateway, port 3020
OPENAI_API_KEY=… yarn step:38                                          # the desk: the key for moderation and voice only
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/one-gateway
