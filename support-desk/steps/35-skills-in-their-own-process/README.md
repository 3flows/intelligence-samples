# Step 35 – Skills in their own process

The warehouse team ships a skill of its own, `shipping` (`track_parcel`), in a **skill group**: a process of its own ([`group.yml`](group.yml), [`shipping.ts`](shipping.ts)), released on its own. The desk's team assistant learns the group's skills at runtime (`skillSources`, `IntelligenceSkillsService`) and offers `shipping` to the support team. Its tool runs in the group, over JSON-RPC: every call carries the turn it belongs to (who asks, their roles, where), signed with the desk's private key (`turns.signingKey`). The group checks it with the public key and refuses a call without it (`turns.required`). Where a tool needs the turn's files or shows a card, it calls back the desk's agent API (`IntelligenceAgentService`, port 3005).

```sh
node --test dist/steps/35-skills-in-their-own-process/step.test.js   # desk and group in one process, the tools still over JSON-RPC

# Two processes: one key pair, the private half for the desk, the public half for the group.
openssl genpkey -algorithm ed25519 -out turns.pem && openssl pkey -in turns.pem -pubout -out turns.pub.pem
TURNS_VERIFY_KEY="$(cat turns.pub.pem)" yarn group:35          # the warehouse's skill group, port 3010
TURNS_SIGNING_KEY="$(cat turns.pem)" yarn step:35              # the desk
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/skills-in-their-own-process
