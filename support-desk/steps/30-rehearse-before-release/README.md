# Step 30 – Rehearse before release

The team's assistant is to move to a cheaper model (`team-candidate`, gpt-4.1-mini). Before it does, it is **rehearsed**: `cases.ts` holds conversations it has to get right (who talks, with which roles and where, what each answer has to show), and `chatbot.rehearsals().rehearse(CASES, { model })` runs them against the chatbot as it is, checks them by code turn by turn and by the judge (`evaluation`, o4-mini), and never acts. `ChatbotRehearsals.compare` sets the two runs side by side. The chatbot also keeps the **facts** of every real turn (`facts.claims`: an action claimed without a tool), and the judge reads quiet conversations in production.

```sh
node --test dist/steps/30-rehearse-before-release/step.test.js   # scripted: the candidate claims a refund nobody did
OPENAI_API_KEY=… yarn rehearse:30                                  # real models: both, side by side; exits 1 if the candidate is worse
```

Tutorial: https://3flows.github.io/intelligence-docs/docs/tutorial/rehearse-before-release
