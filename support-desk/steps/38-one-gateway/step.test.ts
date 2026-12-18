import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Configuration, Platform } from '@3flows/platform';
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import { gatewayRecords, runWithGateway } from '../_shared/gateway.js';
import { ScriptedAI } from '../_shared/scripted-ai.js';
import { triageScript } from '../_shared/triage-script.js';
import { API, eventually, post } from '../_shared/test-helpers.js';
import './account.js';
import './console.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';

const step = './steps/38-one-gateway';
const { articles } = JSON.parse(await readFile(`${step}/articles.json`, 'utf8'));
const settled = (id: string) => eventually(async () => { const t = await post(`${API}/getTicket`, { id }); return t.status !== 'new' && t; });
/** Which models answered: the upstreams of the gateway, by name. */
const upstreams = () => [...new Set(ScriptedAI.requests.map((request) => request.ai))].sort();

describe('Step 38: one gateway', () => {
    before(async () => {
        await runWithGateway(`${step}/intelligence.yml`, `${step}/gateway.yml`);
        await post(`${API}/help-center/importArticles`, { articles });
    });
    after(() => Platform.shutdown());
    beforeEach(() => ScriptedAI.reset(triageScript({}, 'Thanks, we will look into it.')));

    test('the desk holds no provider key for its chat models, embeddings and reranker', async () => {
        const desk = Configuration.parse(await readFile(`${step}/intelligence.yml`, 'utf8')).toRawJSON() as any;
        const throughGateway = desk.ais.filter((ai: any) => ai.provider === 'gateway');
        assert.deepEqual(throughGateway.map((ai: any) => [ai.name, ai.model]), [
            ['DEFAULT', 'smart'], ['triage', 'fast'], ['team-candidate', 'mini'], ['judge', 'reasoning'], ['embeddings', 'vectors'], ['reranker', 'ranking']
        ]);
        assert.ok(throughGateway.every((ai: any) => !ai.connection.apiKey));
    });

    test('triage goes to the alias `fast`, and the gateway picks its model: nothing else changed in the code', async () => {
        const { id } = await post(`${API}/createTicket`, { email: 'ada@example.com', subject: 'Brake pads', body: 'The pads of A-1042 do not fit.' });
        const ticket = await settled(id);

        assert.equal(ticket.triage.department, 'technical');
        assert.deepEqual(upstreams(), ['openai-nano']);
        // Five questions, five requests through the gateway, each recorded with its alias, model and cost.
        const records = (await gatewayRecords()).filter((record) => record.alias === 'fast');
        assert.ok(records.length >= 5);
        assert.ok(records.every((record) => record.outcome === 'ok' && record.route.upstream === 'openai-nano' && record.cost.micros > 0), JSON.stringify(records[0]));
    });

    test('a reply goes to `smart`; when its first model fails, the gateway falls back to the second', async () => {
        const { id } = await post(`${API}/createTicket`, { email: 'ada@example.com', subject: 'Return', body: 'Can I return a helmet?' });
        await settled(id);
        ScriptedAI.reset((request, ai) => {
            if (ai === 'openai-large') throw new Error('rate limited');
            return triageScript({
                // The guardrails of chapters 19 and 20: nothing to stop.
                'payment-details': { value: false, confidence: 0.9, reason: null },
                promises: { value: false, confidence: 0.9, reason: null },
                grounded: { value: true, confidence: 0.9, reason: null }
            }, 'Unused items can be returned within 30 days (Returns and refunds).')(request, ai);
        });

        const answer = await post(`${API}/chat`, { ticketId: id, message: 'Can I return a helmet?' });

        assert.match(answer.answer, /30 days/);
        const fellBack = (await gatewayRecords()).filter((record) => record.alias === 'smart' && record.outcome === 'ok').at(-1)!;
        assert.equal(fellBack.route.upstream, 'anthropic-sonnet');
        assert.deepEqual(fellBack.route.fallbackFrom, ['openai-large']);   // the models it tried before
    });

    test('embeddings and the reranker go through the gateway too', async () => {
        const records = await gatewayRecords();
        assert.ok(records.some((record) => record.kind === 'embed' && record.alias === 'vectors' && record.outcome === 'ok'));
        await post(`${API}/help-center/searchArticles`, { query: 'return a helmet' });
        assert.ok((await gatewayRecords()).some((record) => record.kind === 'rerank' && record.alias === 'ranking' && record.outcome === 'ok'));
    });
});
