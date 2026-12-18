# Step 29 – Tasks

In a direct message, a colleague of the support team asks for work that takes many lookups: *"Which delivery tickets still wait for a shipment?"* The assistant starts a **task** (the skill `tasks`, `IntelligenceChatbotTasksService`) and answers at once. The task works on its own, in a session of its own, as turns of the same person in the same place: the same skills and conditions, so it has `list_tickets` and `look_up_order`, and can't start a task itself. It reports progress (`report_progress`, a card in Slack that changes in place), and when it's done the assistant says the result in the direct message it was asked in.

```sh
node --test dist/steps/29-tasks/step.test.js
SLACK_BOT_TOKEN=xoxb-… SLACK_APP_TOKEN=xapp-… SUPPORT_TEAM=you@your-company.com TEAM_DOMAIN=your-company.com yarn step:29:slack
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/tasks
