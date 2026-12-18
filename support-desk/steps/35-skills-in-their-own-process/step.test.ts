import assert from 'node:assert/strict';
import { generateKeyPairSync } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Configuration, Platform, ServiceClient } from '@3flows/platform';
import { AIChatRequest, Intelligence } from '@3flows/intelligence';
import { slack } from '@3flows/connectors-slack';
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import { ScriptedAI } from '../_shared/scripted-ai.js';
import { API, eventually, post } from '../_shared/test-helpers.js';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';
import { seen } from './shipping.js';

const step = './steps/35-skills-in-their-own-process';

// The desk's key pair: it signs the turns, the group checks them.
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
process.env.TURNS_SIGNING_KEY = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
process.env.TURNS_VERIFY_KEY = publicKey.export({ type: 'spki', format: 'pem' }).toString();

/**
 * The desk and the skill group in one process, as two would run: the group's server is up, the desk reaches it by its
 * remotes, and its tools are called over JSON-RPC with the turn signed along (`prefer: remote`). Every AI is scripted.
 */
async function runDeskAndGroup(): Promise<void> {
    await Intelligence.run({
        load: async () => {
            const desk = Configuration.parse(await readFile(`${step}/intelligence.yml`, 'utf8')).toRawJSON() as any;
            const group = Configuration.parse(await readFile(`${step}/group.yml`, 'utf8')).toRawJSON() as any;
            desk.services = [...desk.services, ...group.services];
            desk.https = [...desk.https, ...group.https];
            desk.turns = { ...desk.turns, ...group.turns };
            desk.ais = desk.ais.map((ai: any) => ({ ...ai, provider: 'scripted', connection: {} }));
            return new Configuration(desk);
        }
    });
}

function clientContext() {
    const services = new ServiceClient({}, undefined, Platform.runtime());
    return { service: services.service.bind(services) };
}
const outbox = () => slack(clientContext()).connector('teamSlack').outbox();
const inject = (id: string, payload: Record<string, unknown>) => slack(clientContext()).connector('teamSlack').inject({ id, type: 'message.created', payload: { type: 'message', channel_type: 'im', ...payload } });
const answerIn = (channel: string) => eventually(async () => (await outbox()).messages.find((message) => message.channel === channel));
const toolsOf = (request: AIChatRequest) => (request.tools ?? []).map((tool) => tool.name).sort();
const resultOf = (request: AIChatRequest) => request.messages.filter((message) => message.role === 'tool').at(-1)?.content;

describe('Step 35: skills in their own process', () => {
    before(async () => {
        await runDeskAndGroup();
        await post(`${API}/orders/seedOrders`);
    });
    after(() => Platform.shutdown());
    beforeEach(() => { seen.length = 0; });

    test('the team gets the warehouse’s skill: described by the group, its tool run there, as the person who asked', async () => {
        ScriptedAI.reset((request) => {
            const result = resultOf(request);
            if (result) return `Parcel: ${String(result)}`;
            return toolsOf(request).includes('track_parcel')
                ? { text: '', toolCalls: [{ id: 'c1', name: 'track_parcel', arguments: { order: 'A-1042' } }] }
                : 'I can’t track parcels.';
        });

        await inject('dm-parcel-1', { channel: 'DMIA', user: 'UMIA', text: 'Where is the parcel of A-1042?', ts: '100.000' });

        const answer = await answerIn('DMIA');
        assert.match(answer.text, /"carrier":"DHL".*"status":"in transit"/);
        // The group's skill: its instructions and its tool, next to the desk's own.
        const [request] = ScriptedAI.requests;
        assert.ok(toolsOf(request).includes('track_parcel') && toolsOf(request).includes('look_up_order'));
        assert.match(JSON.stringify(request.instructions), /track it by its order number/);
        // The tool saw Mia, with her role, in her direct message: the turn came along, signed.
        assert.deepEqual(seen, [{ subject: 'slack:UMIA', roles: ['support'], place: 'private', chatbot: 'team' }]);
    });

    test('outside support, the skill is not offered', async () => {
        ScriptedAI.reset(() => 'ok');
        await inject('dm-parcel-2', { channel: 'DOTTO', user: 'UOTTO', text: 'Where is the parcel of A-1042?', ts: '200.000' });
        await answerIn('DOTTO');

        assert.ok(!toolsOf(ScriptedAI.requests.at(-1)!).includes('track_parcel'));
        assert.deepEqual(seen, []);
    });

    test('the group describes its skills, with their versions', async () => {
        const described = await post('http://localhost:3010/skills/.jsonrpc', { jsonrpc: '2.0', id: 1, method: 'skills.describe', params: {} });
        const shipping = described.result.skills.find((skill: any) => skill.name === 'shipping');
        assert.equal(shipping.version, '1.0.0');
        assert.deepEqual(shipping.tools, [{ service: 'ShippingService', prefer: 'remote' }]);
    });

    test('a call without the desk’s signed turn is refused: the envelope is the group’s authentication', async () => {
        const response = await post('http://localhost:3010/shipping/.jsonrpc', { jsonrpc: '2.0', id: 1, method: 'trackParcel', params: { order: 'A-1042' } });

        assert.ok(response.error, JSON.stringify(response));
        assert.deepEqual(seen, []);
    });
});
