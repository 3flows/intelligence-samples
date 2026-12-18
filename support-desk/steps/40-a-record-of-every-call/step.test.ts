import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Platform } from '@3flows/platform';
import { AIs, Gateways } from '@3flows/intelligence';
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

const step = './steps/40-a-record-of-every-call';
// The key that signs the journal's checkpoints. In production: from the vault, or an HSM.
process.env.JOURNAL_CHECKPOINT_KEY = generateKeyPairSync('ec', { namedCurve: 'P-384' }).privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

const settled = (id: string) => eventually(async () => { const t = await post(`${API}/getTicket`, { id }); return t.status !== 'new' && t; });
const script = triageScript({
    'payment-details': { value: false, confidence: 0.9, reason: null },
    promises: { value: false, confidence: 0.9, reason: null },
    grounded: { value: true, confidence: 0.9, reason: null }
}, 'A colleague will get back to you.');
const journal = () => Platform.runtime().get<Gateways>('gateways').journal('gateway-audit').read();
const DAY = 24 * 60 * 60 * 1000;

describe('Step 40: a record of every call', () => {
    let ticketId: string;

    before(async () => {
        await runWithGateway(`${step}/intelligence.yml`, `${step}/gateway.yml`);
        ScriptedAI.reset(script);
        ticketId = (await post(`${API}/createTicket`, { email: 'ada@example.com', subject: 'Refund', body: 'Please refund my order.' })).id;
        await settled(ticketId);
    });
    after(() => Platform.shutdown());
    beforeEach(() => ScriptedAI.reset(script));

    test('what customers write reaches the model without their address and phone number', async () => {
        await post(`${API}/chat`, { ticketId, message: 'Write to ada.lovelace@example.com or call +49 30 1234 5678.' });

        // What the model got: the ticket and the question travel as inputs.
        const sent = JSON.stringify(ScriptedAI.requests.filter((request) => request.ai === 'openai-large').at(-1)!);
        assert.match(sent, /Write to \[redacted:email\] or call \[redacted:phone\]/);
        assert.doesNotMatch(sent, /ada\.lovelace@example\.com|1234 5678/);
        const record = (await gatewayRecords()).filter((entry) => entry.alias === 'smart').at(-1)!;
        assert.ok(record.policy.applied.some((applied: string) => applied.startsWith('redacted:')));
    });

    test('the record keeps the request as the model got it, redacted, and goes after 30 days', async () => {
        const record = (await gatewayRecords()).filter((entry) => entry.alias === 'smart').at(-1)!;

        // The request as the model got it: the instructions, and the question, redacted.
        assert.match(JSON.stringify(record.content), /support assistant of Velo/);
        assert.match(JSON.stringify(record.content), /Write to \[redacted:email\] or call \[redacted:phone\]/);
        assert.doesNotMatch(JSON.stringify(record.content), /ada\.lovelace@example\.com/);
        assert.ok(Math.abs(record.expiresAt - Date.parse(record.at) - 30 * DAY) < 1000);   // from when it was written
    });

    test('every request is in the journal, without content', async () => {
        const entries = await journal();

        assert.ok(entries.filter((read) => read.entry.type === 'gateway.request').length >= 6);   // triage, and the reply
        assert.doesNotMatch(JSON.stringify(entries), /redacted:email|Write to|refund my order/);
    });

    test('the judge’s requests go upstream only once their intent is in the journal', async () => {
        const judge = Platform.runtime().get<AIs>('ais').get('judge');
        await judge.chat().message({ role: 'user', content: 'Was the customer helped?' }).ask();

        const types = (await journal()).map((read) => read.entry.type);
        assert.ok(types.includes('gateway.request.audited'));
        assert.equal(ScriptedAI.requests.filter((request) => request.ai === 'openai-reasoning').length, 1);
    });
});
