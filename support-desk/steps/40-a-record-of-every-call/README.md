# Step 40 – A record of every call

The gateway keeps a record of every request, as the model got it, **redacted** (`recording.content: redacted`), for 30 days; and every request in an append-only, tamper-evident **journal** (`gateway-audit`), without content. The policy's **obligations** do the rest: `redact` takes addresses, phone numbers, IBANs and card numbers out of what reaches the model for `smart` and `mini`; `audit` lets the judge's requests go upstream only once the journal has them.

```sh
node --test dist/steps/40-a-record-of-every-call/step.test.js
JOURNAL_CHECKPOINT_KEY="$(openssl ecparam -name secp384r1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt)" \
OPENAI_API_KEY=… ANTHROPIC_API_KEY=… JINA_API_KEY=… yarn gateway:40
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/a-record-of-every-call
