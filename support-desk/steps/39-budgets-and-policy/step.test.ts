import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Platform } from '@3flows/platform';
import { AIs } from '@3flows/intelligence';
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

const step = './steps/39-budgets-and-policy';
const settled = (id: string) => eventually(async () => { const t = await post(`${API}/getTicket`, { id }); return t.status !== 'new' && t; });
const script = triageScript({
    'payment-details': { value: false, confidence: 0.9, reason: null },
    promises: { value: false, confidence: 0.9, reason: null },
    grounded: { value: true, confidence: 0.9, reason: null }
}, 'Unused items can be returned within 30 days (Returns and refunds).');
/** The last reply: asked for `smart`, recorded under the alias that answered it. */
const lastSmart = async () => (await gatewayRecords()).filter((record) => record.alias === 'smart' || record.alias === 'mini').at(-1)!;
const ask = (ai: string) => Platform.runtime().get<AIs>('ais').get(ai).chat().message({ role: 'user', content: 'Hi' }).ask();

describe('Step 39: budgets and policy', () => {
    let ticketId: string;

    before(async () => {
        await runWithGateway(`${step}/intelligence.yml`, `${step}/gateway.yml`, (yaml) => {
            const velo = yaml.gateways.find((gateway: any) => gateway.name === 'velo');
            // For the test: a day of `smart` is one cent. A request reserves its estimate first (its prompt, and 500
            // tokens of answer: about 0.4 cents), and settles what it cost.
            velo.config.budgets.find((budget: any) => budget.name === 'smart-day').limit = 0.01;
            // An alias nobody permitted, and a client that asks for it.
            velo.config.aliases.premium = { candidates: [{ upstream: 'anthropic-sonnet' }] };
            yaml.ais.push({ name: 'premium', provider: 'gateway', model: 'premium', connection: { service: 'gateways', path: '/ai-gateway' } });
        });
        ScriptedAI.reset(script);
        ticketId = (await post(`${API}/createTicket`, { email: 'ada@example.com', subject: 'Return', body: 'Can I return a helmet?' })).id;
        await settled(ticketId);
    });
    after(() => Platform.shutdown());
    beforeEach(() => ScriptedAI.reset(script));

    test('the policy shapes what it permits: a reply asks for 600 tokens, the model is asked for 500', async () => {
        await post(`${API}/chat`, { ticketId, message: 'Can I return a helmet?' });

        const [reply] = ScriptedAI.requests.filter((request) => request.ai === 'openai-large');
        assert.equal(reply.options?.maxTokens, 500);
        assert.ok((await lastSmart()).policy.applied.includes('max-tokens:500'));
    });

    test('the day of `smart` is spent: the next reply comes from `mini`, and says so', async () => {
        // A long reply: 2,000 tokens in, 1,000 out cost 1.1 cents, more than is left of the day.
        const usual = ScriptedAI.usage;
        ScriptedAI.usage = { promptTokens: 2000, completionTokens: 1000, totalTokens: 3000 };
        await post(`${API}/chat`, { ticketId, message: 'Tell me everything about returns.' });
        ScriptedAI.usage = usual;
        assert.equal((await lastSmart()).route.upstream, 'openai-large');

        ScriptedAI.reset(script);
        await post(`${API}/chat`, { ticketId, message: 'And a bell?' });

        assert.deepEqual([...new Set(ScriptedAI.requests.filter((request) => request.ai.startsWith('openai-') && request.ai !== 'openai-nano').map((request) => request.ai))], ['openai-mini']);
        const record = await lastSmart();
        assert.equal(record.route.upstream, 'openai-mini');
        assert.ok(record.policy.applied.includes('budget-downgrade:smart-day'));
    });

    test('triage under its permit: no tools, at most 300 tokens', async () => {
        const { id } = await post(`${API}/createTicket`, { email: 'grace@example.com', subject: 'Invoice', body: 'I need an invoice for A-1043.' });
        await settled(id);

        const triage = ScriptedAI.requests.filter((request) => request.ai === 'openai-nano');
        assert.equal(triage.length, 5);
        assert.ok(triage.every((request) => !request.tools?.length && (request.options?.maxTokens ?? 0) <= 300));
    });

    test('what nobody permitted is denied, and recorded as denied', async () => {
        await assert.rejects(ask('premium'), (error: any) => error.code === 'GATEWAY_POLICY_DENIED' && error.status === 403);

        const denied = (await gatewayRecords()).find((record) => record.alias === 'premium')!;
        assert.equal(denied.outcome, 'denied');
        assert.equal(denied.code, 'GATEWAY_POLICY_DENIED');
        assert.ok(!ScriptedAI.requests.some((request) => request.ai === 'anthropic-sonnet'), 'nothing went upstream');
    });

    test('an alias that does not exist is refused, too', async () => {
        const ais = Platform.runtime().get<AIs>('ais');
        await assert.rejects(
            ais.get('DEFAULT').chat().message({ role: 'user', content: 'Hi' }).options({ providerOptions: { model: 'gpt-5-ultra' } } as never).ask(),
            (error: any) => error.code === 'GATEWAY_ALIAS_UNKNOWN'
        );
    });
});
