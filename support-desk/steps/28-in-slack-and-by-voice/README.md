# Step 28 – In Slack and by voice

The support team gets an assistant in its Slack: the chatbot `team`, on a **connector channel** (`@3flows/connectors-slack`). A mention starts a thread; a direct message starts a conversation. Slack has no token, so the application decides who a turn is for (`ChatbotPrincipals.resolve`): a member of the company's workspace, by the address the workspace has for them, with the role `support` for the support team. Orders are a skill for the support team in a direct message only (`when: { roles: [support], place: private }`). A voice clip is transcribed (`transcription`), and the answer to it is spoken too (`speech`).

```sh
node --test dist/steps/28-in-slack-and-by-voice/step.test.js   # the workspace in memory: mentions, direct messages, a voice clip

# With your own Slack app (Socket Mode; scopes app_mentions:read, chat:write, im:history, files:read, files:write, users:read, users:read.email)
SLACK_BOT_TOKEN=xoxb-… SLACK_APP_TOKEN=xapp-… SUPPORT_TEAM=you@your-company.com TEAM_DOMAIN=your-company.com yarn step:28:slack
```

`@3flows/connectors-slack` is a `next` release (0.2.0-next.12).

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/in-slack-and-by-voice
