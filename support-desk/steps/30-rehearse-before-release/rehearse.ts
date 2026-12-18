import { readFile, writeFile } from 'node:fs/promises';
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import { Platform } from '@3flows/platform';
import { ChatbotRehearsalReport, ChatbotRehearsals, Intelligence } from '@3flows/intelligence';
import { runReal } from '../_shared/real.js';
import { post, API } from '../_shared/test-helpers.js';
import { CASES } from './cases.js';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';

// Before the team's assistant moves to a cheaper model: the cases with the model it has, and with the candidate.
//   OPENAI_API_KEY=… yarn rehearse:30                 (CANDIDATE=team-candidate by default)
const step = './steps/30-rehearse-before-release';
await runReal(`${step}/intelligence.yml`);
const { articles } = JSON.parse(await readFile(`${step}/articles.json`, 'utf8'));
await post(`${API}/help-center/importArticles`, { articles });
await post(`${API}/orders/seedOrders`);

const team = Intelligence.chatbots().chatbot('team').get();
const show = (report: ChatbotRehearsalReport) => {
    console.log(`\n${report.model}: ${report.totals.passed}/${report.totals.cases} cases, ${report.totals.checksPassed}/${report.totals.checks} checks`);
    for (const result of report.cases) {
        const failed = result.checks.filter((check) => !check.passed).map((check) => check.check);
        console.log(`  ${result.passed ? '✔' : '✖'} ${result.name}${result.verdict ? ` (judge: ${result.verdict.outcome})` : ''}${failed.length ? ` — ${failed.join('; ')}` : ''}`);
    }
};
const baseline = await team.rehearsals().rehearse(CASES);
show(baseline);
const candidate = await team.rehearsals().rehearse(CASES, { model: process.env.CANDIDATE ?? 'team-candidate' });
show(candidate);

const comparison = ChatbotRehearsals.compare(baseline, candidate);
console.log(`\nbetter: ${comparison.better.join(', ') || 'none'}\nworse:  ${comparison.worse.join(', ') || 'none'}`);
await writeFile(`${step}/rehearsal.json`, JSON.stringify({ baseline, candidate, comparison }, null, 2));
await Platform.shutdown();
// A candidate that is worse anywhere doesn't go live.
process.exitCode = comparison.worse.length ? 1 : 0;
