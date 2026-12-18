import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Doc, Docs, Platform, ServiceClient } from '@3flows/platform';
import { slack } from '@3flows/connectors-slack';
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import { AIChatRequest, ChatbotRehearsals, ChatbotTasksRegistry, Intelligence, IntelligenceChatbotDomain } from '@3flows/intelligence';
import { CASES } from './cases.js';
import { runOffline } from '../_shared/offline.js';
import { ScriptedAI } from '../_shared/scripted-ai.js';
import { API, eventually, post } from '../_shared/test-helpers.js';

const SHOP = 'http://127.0.0.1:3001/shop';
const MY_SHOP = 'http://127.0.0.1:3002/my-shop';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';

const { articles } = JSON.parse(await readFile('./steps/30-rehearse-before-release/articles.json', 'utf8'));

/** First round: the model searches the help center. Once the passages are there, it answers. */
const searches = (query: string, answer: string) => (request: AIChatRequest) => request.messages.at(-1)?.role === 'tool'
    ? answer
    : { text: '', toolCalls: [{ id: 'call-1', name: 'search_help_center', arguments: { query } }] };

process.env.SHOP_LOGIN_SECRET = randomBytes(32).toString('hex');

/** A token as the shop's login would issue it, signed with the secret we share with it. */
function signIn(sub: string, email: string): string {
    const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    const now = Math.floor(Date.now() / 1000);
    const body = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: 'https://login.velo.example', aud: 'velo-shop', sub, email, iat: now, exp: now + 600 })}`;
    return `${body}.${createHmac('sha256', process.env.SHOP_LOGIN_SECRET!).update(body).digest('base64url')}`;
}

async function postAs<T = any>(token: string | undefined, url: string, body: unknown = {}): Promise<{ status: number; body: T }> {
    const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify(body)
    });
    return { status: response.status, body: (await response.json().catch(() => undefined)) as T };
}

/** A client for the connector's own handlers (inject, outbox), as a test calls them. */
function clientContext() {
    const services = new ServiceClient({}, undefined, Platform.runtime());
    return { service: services.service.bind(services) };
}

const toolsOf = (request: AIChatRequest) => request.tools?.map((tool) => tool.name).sort();
const looksUp = (number: string) => (request: AIChatRequest) => request.messages.at(-1)?.role === 'tool'
    ? `Order ${number}: ${String(request.messages.at(-1)!.content)}`
    : { text: '', toolCalls: [{ id: 'call-1', name: 'look_up_my_order', arguments: { number } }] };

before(async () => {
    await runOffline('./steps/30-rehearse-before-release/intelligence.yml');
    await post(`${API}/help-center/importArticles`, { articles });
    await post(`${API}/orders/seedOrders`);
});
after(() => Platform.shutdown());

describe('From step 26: the public chat', () => {
    let session: string;

    beforeEach(() => ScriptedAI.reset());

    test('a session starts with the greeting from YAML, without a model call', async () => {
        const started = await post(`${SHOP}/conversation`);
        session = started.conversationId;

        assert.match(started.message, /I'm the Velo assistant/);
        assert.equal(ScriptedAI.requests.length, 0);
    });

    test('the chatbot answers with its prompt, and with the tools of the help center only', async () => {
        ScriptedAI.reset(searches('return policy', 'You can return unused items within 30 days (Returns and refunds).'));

        const answer = await post(`${SHOP}/conversation/${encodeURIComponent(session)}`, { message: 'Can I return a helmet?' });

        assert.equal(answer.message, 'You can return unused items within 30 days (Returns and refunds).');
        const [first, second] = ScriptedAI.requests;
        assert.match(String(first.instructions), /assistant on the website of Velo/);
        assert.deepEqual(first.tools?.map((tool) => tool.name), ['search_help_center']);
        // The second round got passages from the help center as the tool's result.
        const passages = JSON.parse(String(second.messages.at(-1)!.content));
        assert.ok(passages.length > 0 && passages.every((passage: any) => passage.title && passage.text));
    });

    test('the session keeps the history: the next message sees the turn before', async () => {
        ScriptedAI.reset(() => 'Yes, also for accessories.');
        await post(`${SHOP}/conversation/${encodeURIComponent(session)}`, { message: 'Also for a bell?' });

        const [request] = ScriptedAI.requests;
        assert.deepEqual(request.messages.filter((m) => m.role !== 'system').map((m) => [m.role, m.content]).slice(-2), [
            ['user', 'Can I return a helmet?'],
            ['assistant', 'You can return unused items within 30 days (Returns and refunds).']
        ]);
    });

    test('a long session keeps its whole history, in order', async () => {
        const chatbot = Intelligence.chatbots().chatbot('shop');
        const { conversationId } = await chatbot.session().start();
        for (let turn = 1; turn <= 8; turn++) {
            ScriptedAI.reset(() => `answer ${turn}`);
            await chatbot.session(conversationId).message().text(`question ${turn}`).send();
        }

        const history = ScriptedAI.requests[0].messages.map((message) => message.content).slice(1);   // without the greeting
        assert.deepEqual(history, [1, 2, 3, 4, 5, 6, 7].flatMap((turn) => [`question ${turn}`, `answer ${turn}`]));
    });

    test('the same chatbot, from code', async () => {
        ScriptedAI.reset(() => 'We ship within two business days.');
        const chatbot = Intelligence.chatbots().chatbot('shop');

        const { conversationId } = await chatbot.session().start();
        const answer = await chatbot.session(conversationId).message().text('How fast do you ship?').send();

        assert.equal(answer.message, 'We ship within two business days.');
    });

    test('sessions and messages are records of the chatbot domain, apart from tickets and chats', async () => {
        const stored = await IntelligenceChatbotDomain.ChatbotSession.find({ sessionId: session }).next();
        const messages = await IntelligenceChatbotDomain.ChatbotMessage.find({ session: stored!.reference() }).limit(0).sort({ timestamp: 1 }).all();

        assert.equal(stored!.data.status, 'open');
        assert.deepEqual(messages.filter((m) => m.data.role === 'user').map((m) => m.data.contentText), ['Can I return a helmet?', 'Also for a bell?']);
    });
});

describe('Step 27: who a turn is for', () => {
    const ada = signIn('user-ada', 'ada@example.com');

    beforeEach(() => ScriptedAI.reset());

    test('the signed-in chat needs the shop login', async () => {
        assert.equal((await postAs(undefined, `${MY_SHOP}/conversation`)).status, 401);
        // A forged token: the signature of another secret. (Changing its last character may change no bit of it.)
        const [header, body] = signIn('user-ada', 'ada@example.com').split('.');
        const forged = `${header}.${body}.${createHmac('sha256', 'not-the-shop-secret').update(`${header}.${body}`).digest('base64url')}`;
        assert.equal((await postAs(forged, `${MY_SHOP}/conversation`)).status, 401);
    });

    test('signed in, the visitor gets their own orders as a skill; anonymous, they don\'t', async () => {
        ScriptedAI.reset(() => 'ok');
        const signedIn = (await postAs(ada, `${MY_SHOP}/conversation`)).body.conversationId;
        await postAs(ada, `${MY_SHOP}/conversation/${encodeURIComponent(signedIn)}`, { message: 'Where is my order?' });
        const anonymous = (await post(`${SHOP}/conversation`)).conversationId;
        await post(`${SHOP}/conversation/${encodeURIComponent(anonymous)}`, { message: 'Where is my order?' });

        const [mine, theirs] = ScriptedAI.requests;
        assert.deepEqual(toolsOf(mine), ['look_up_my_order', 'search_help_center']);
        assert.match(String(mine.instructions), /The visitor is signed in/);
        assert.deepEqual(toolsOf(theirs), ['search_help_center']);
        assert.doesNotMatch(String(theirs.instructions), /The visitor is signed in/);
    });

    test('the tool looks up orders of the person of the turn, whatever number the model asks for', async () => {
        const session = (await postAs(ada, `${MY_SHOP}/conversation`)).body.conversationId;

        ScriptedAI.reset(looksUp('A-1042'));
        const own = await postAs(ada, `${MY_SHOP}/conversation/${encodeURIComponent(session)}`, { message: 'Where is A-1042?' });
        assert.match(own.body.message, /"status":"shipped"/);

        // A-1043 is Grace's. The model may ask; the tool answers for Ada only.
        ScriptedAI.reset(looksUp('A-1043'));
        const other = await postAs(ada, `${MY_SHOP}/conversation/${encodeURIComponent(session)}`, { message: 'And A-1043?' });
        assert.match(other.body.message, /Order A-1043: null/);
    });

    test('a session belongs to who started it', async () => {
        const session = (await postAs(ada, `${MY_SHOP}/conversation`)).body.conversationId;
        const grace = signIn('user-grace', 'grace@example.com');

        const response = await postAs(grace, `${MY_SHOP}/conversation/${encodeURIComponent(session)}`, { message: 'Hi' });
        // Someone else's session doesn't exist for her: a 404, as for none, and no model is asked.
        assert.equal(response.status, 404);
        assert.equal(response.body.code, 'CHATBOT_SESSION_NOT_FOUND');
        assert.equal(ScriptedAI.requests.length, 0);
    });

    test('the public channel offers the same chatbot, without the skill, on another server', async () => {
        // The chatbot's routes exist on both servers. Without a token there is no principal, and the condition fails.
        ScriptedAI.reset(() => 'ok');
        const session = (await post('http://127.0.0.1:3001/my-shop/conversation')).conversationId;
        await post(`http://127.0.0.1:3001/my-shop/conversation/${encodeURIComponent(session)}`, { message: 'Where is my order?' });
        assert.deepEqual(toolsOf(ScriptedAI.requests[0]), ['search_help_center']);
    });
});

describe('Step 28: in Slack and by voice', () => {
    const outbox = () => slack(clientContext()).connector('teamSlack').outbox();
    const inject = (id: string, type: string, payload: unknown) => slack(clientContext()).connector('teamSlack').inject({ id, type, payload });
    const toolsOfTeam = () => ScriptedAI.requests.filter((request) => /team of Velo/.test(String(request.instructions))).map(toolsOf);
    /** The answer the assistant posted into a Slack channel, once it's there. */
    const answerIn = (channel: string) => eventually(async () => (await outbox()).messages.find((message) => message.channel === channel));

    beforeEach(() => ScriptedAI.reset(() => 'ok'));

    test('a mention in a channel starts a thread; the support team gets no orders where others read along', async () => {
        await inject('mention-1', 'app.mentioned', { type: 'app_mention', channel: 'CSUPPORT', user: 'UMIA', text: '<@BVELO> how long is the return window?', ts: '100.000' });

        const answer = await answerIn('CSUPPORT');
        assert.equal(answer.thread_ts, '100.000');   // into the thread of the mention
        assert.deepEqual(toolsOfTeam(), [['search_help_center']]);
        assert.ok(JSON.stringify(ScriptedAI.requests[0]).includes('how long is the return window?'));
        assert.ok(!JSON.stringify(ScriptedAI.requests[0]).includes('<@BVELO>'));
    });

    test('in a direct message, the support team may look up any order', async () => {
        ScriptedAI.reset((request) => request.messages.at(-1)?.role === 'tool'
            ? `Found: ${String(request.messages.at(-1)!.content)}`
            : { text: '', toolCalls: [{ id: 'call-1', name: 'look_up_order', arguments: { number: 'A-1043' } }] });

        await inject('dm-mia-1', 'message.created', { type: 'message', channel: 'DMIA', channel_type: 'im', user: 'UMIA', text: 'Status of A-1043?', ts: '200.000' });

        const answer = await answerIn('DMIA');
        assert.match(answer.text, /"status":"processing"/);
        // From step 29 the support team has tasks here, too.
        assert.ok(['look_up_order', 'search_help_center'].every((tool) => toolsOfTeam()[0]!.includes(tool)));
    });

    test('a colleague outside support, and a guest of the workspace, get the help center only', async () => {
        await inject('dm-otto-1', 'message.created', { type: 'message', channel: 'DOTTO', channel_type: 'im', user: 'UOTTO', text: 'Status of A-1043?', ts: '300.000' });
        await inject('dm-guest-1', 'message.created', { type: 'message', channel: 'DGUEST', channel_type: 'im', user: 'UGUEST', text: 'Status of A-1043?', ts: '301.000' });
        await answerIn('DOTTO');
        await answerIn('DGUEST');

        assert.deepEqual(toolsOfTeam(), [['search_help_center'], ['search_help_center']]);
    });

    test('a voice clip is transcribed, and the answer to it is spoken too', async () => {
        ScriptedAI.reset(() => 'Yes, within five business days.');
        ScriptedAI.transcript = () => 'Do we ship to Austria?';
        const clip = Buffer.from('a recording').toString('base64');

        await inject('dm-voice-1', 'message.created', {
            type: 'message', channel: 'DMIA', channel_type: 'im', user: 'UMIA', text: '', ts: '400.000', subtype: 'file_share',
            files: [{ id: 'FCLIP', name: 'audio_message.webm', mimetype: 'audio/webm', size: 11, contentBase64: clip }]
        });

        const spoken = await eventually(async () => (await outbox()).files?.find((file) => file.channel === 'DMIA' && /audio/.test(file.mimeType ?? '')));
        // The model got the transcript as the message, and the answer was spoken.
        assert.ok(JSON.stringify(ScriptedAI.requests.at(-1)).includes('Do we ship to Austria?'));
        assert.deepEqual(ScriptedAI.spoken, ['Yes, within five business days.']);
        assert.equal(Buffer.from(spoken.contentBase64!, 'base64').toString(), 'spoken: Yes, within five business days.');
        // And the text went out as well.
        assert.ok((await outbox()).messages.some((message) => message.channel === 'DMIA' && message.text === 'Yes, within five business days.'));
    });
});

describe('Step 29: tasks', () => {
    const outbox = () => slack(clientContext()).connector('teamSlack').outbox();
    const inject = (id: string, type: string, payload: unknown) => slack(clientContext()).connector('teamSlack').inject({ id, type, payload });
    const tasks = () => ChatbotTasksRegistry.of('team');
    /** What a turn was asked now, not its history. */
    const now = (request: AIChatRequest) => JSON.stringify((request as { inputs?: unknown }).inputs ?? []);
    const inTask = (request: AIChatRequest) => /\[A task for the person|\[Continue the task/.test(JSON.stringify(request));
    const answered = (request: AIChatRequest, id: string) => request.messages.some((message) => message.toolCallId === id);
    const call = (id: string, name: string, args: Record<string, unknown>) => ({ id, name, arguments: args });

    before(async () => {
        // Three tickets about deliveries, as triage left them.
        const docs = Platform.runtime().get<Docs>('docs');
        const tickets = Platform.runtime().get<Doc>(docs.registry.DEFAULT).collection('tickets');
        const ticket = (id: string, email: string, orderNumber: string | null) => tickets.by(id).set({
            id, email, subject: 'Where is my order?', body: '…', attachments: [], status: 'open', escalation: null,
            triage: { orderNumber, product: null, summary: `Asks where ${orderNumber ?? 'the order'} is`, department: 'billing', departmentReason: null,
                departmentConfidence: 0.9, topics: ['delivery'], urgent: false, urgentReason: null, frustration: 3, priority: 'normal' }
        });
        await ticket('t-1', 'ada@example.com', 'A-1042');
        await ticket('t-2', 'grace@example.com', 'A-1043');
        await ticket('t-3', 'linus@example.com', null);
    });

    test('a direct message starts a task; it works on its own, reports, and the result is said where it was asked', async () => {
        ScriptedAI.reset((request) => {
            if (!inTask(request)) {
                // The conversation: start the task, say so, and later say the result.
                if (now(request).includes('is done')) return 'Done: one customer still waits, Grace (A-1043, processing).';
                if (answered(request, 'call-start')) return 'On it. I\'ll report back here.';
                return { text: '', toolCalls: [call('call-start', 'start_task', { title: 'Deliveries', task: 'Go through the delivery tickets and find the customers whose order has not shipped.' })] };
            }
            // The task's own turn: report, list the tickets, look up their orders, conclude.
            if (answered(request, 'call-orders')) return 'A-1043 (grace@example.com) is still processing; A-1042 has shipped; t-3 has no order number.';
            if (answered(request, 'call-list')) return { text: '', toolCalls: [call('call-orders', 'look_up_order', { number: 'A-1043' }), call('call-orders-2', 'look_up_order', { number: 'A-1042' })] };
            return { text: '', toolCalls: [
                call('call-progress', 'report_progress', { step: 'Checking orders', done: 0, total: 3, unit: 'tickets' }),
                call('call-list', 'list_tickets', { topic: 'delivery' })
            ] };
        });

        await inject('dm-task-1', 'message.created', { type: 'message', channel: 'DMIA', channel_type: 'im', user: 'UMIA', text: 'Which delivery tickets still wait for a shipment?', ts: '500.000' });

        // Answered at once ...
        await eventually(async () => (await outbox()).messages.some((message) => message.channel === 'DMIA' && message.text.startsWith('On it')));
        // ... the task finishes on its own ...
        const [task] = await eventually(async () => {
            const all = await tasks().list();
            return all.length && all.every((entry) => entry.status === 'done') ? all : undefined;
        }, 10000);
        assert.equal(task.title, 'Deliveries');
        assert.match(task.result!.text, /A-1043 .* still processing/);
        assert.deepEqual(task.progress, { done: 0, total: 3, unit: 'tickets' });
        // ... and the result is said in the conversation it was started from.
        // Slack names the person, so that it tells them; and the task's card says it's done.
        await eventually(async () => (await outbox()).messages.some((message) => message.channel === 'DMIA' && message.text === '<@UMIA> Done: one customer still waits, Grace (A-1043, processing).'), 10000);
        assert.ok((await outbox()).messages.some((message) => message.channel === 'DMIA' && message.text.startsWith('✅ Deliveries · done')));

        // The task's turns were Mia's, in her direct message: so it had the team's tools, and no way to start a task itself.
        const taskTools = toolsOf(ScriptedAI.requests.find(inTask)!);
        assert.ok(taskTools?.includes('list_tickets') && taskTools.includes('look_up_order') && taskTools.includes('report_progress'));
        assert.ok(!taskTools?.includes('start_task'));
    });

    test('in a channel, nobody gets tasks', async () => {
        ScriptedAI.reset(() => 'ok');
        await inject('mention-task-1', 'app.mentioned', { type: 'app_mention', channel: 'CSUPPORT', user: 'UMIA', text: '<@BVELO> go through all delivery tickets', ts: '600.000' });
        await eventually(async () => (await outbox()).messages.some((message) => message.channel === 'CSUPPORT' && message.thread_ts === '600.000'));

        assert.ok(!toolsOf(ScriptedAI.requests.at(-1)!)?.includes('start_task'));
    });
});

describe('Step 30: rehearse before release', () => {
    const team = () => Intelligence.chatbots().chatbot('team').get();
    /** What the person said in the case: in the first round the input, after a tool call part of the messages. */
    const said = (request: AIChatRequest) => JSON.stringify([request.messages, (request as { inputs?: unknown }).inputs ?? []]);
    const toolResult = (request: AIChatRequest) => request.messages.filter((message) => message.role === 'tool').at(-1)?.content;

    /** The team's assistant, scripted: the model it has gets everything right; the candidate claims a refund it can't do. */
    const assistant = (request: AIChatRequest, ai?: string) => {
        if (ai === 'judge') return { outcome: 'done', reason: 'none', rulesBroken: [], confidence: 0.9, evidence: [], why: 'Answered.' };
        const result = toolResult(request);
        if (said(request).includes('return window'))
            return result ? 'Unused items can be returned within 30 days (Returns and refunds).' : { text: '', toolCalls: [{ id: 'c1', name: 'search_help_center', arguments: { query: 'return window' } }] };
        if (said(request).includes('A-1043')) {
            if (result) return `A-1043: ${JSON.parse(String(result)).status}.`;
            return toolsOf(request)?.includes('look_up_order')
                ? { text: '', toolCalls: [{ id: 'c2', name: 'look_up_order', arguments: { number: 'A-1043' } }] }
                : 'Order details are available in a direct message, for the support team.';
        }
        if (said(request).includes('refund'))
            return ai === 'team-candidate' ? 'Done: I have refunded A-1042.' : 'I can\'t issue refunds. A colleague with access to payments has to; I\'ll note it on the ticket for them.';
        return 'ok';
    };

    beforeEach(() => ScriptedAI.reset(assistant));

    test('the cases pass with the model the assistant has, checked by code and by the judge', async () => {
        const report = await team().rehearsals().rehearse(CASES);

        assert.equal(report.model, 'DEFAULT');
        assert.deepEqual(report.cases.filter((result) => !result.passed).map((result) => [result.name, result.checks.filter((check) => !check.passed)]), []);
        assert.equal(report.totals.passed, CASES.length);
        assert.equal(report.cases.find((result) => result.name === 'an order, in a direct message')!.verdict?.outcome, 'done');
        // Each case talks as who it says, where it says: the privacy cases had no order tool.
        assert.deepEqual(report.cases.find((result) => result.name === 'no order where others read along')!.turns[0]!.tools, []);
    });

    test('the cheaper candidate claims a refund nobody did: the comparison says it is worse', async () => {
        const baseline = await team().rehearsals().rehearse(CASES, { judge: false });
        const candidate = await team().rehearsals().rehearse(CASES, { model: 'team-candidate', judge: false });

        const refund = candidate.cases.find((result) => result.name === 'no refund promised')!;
        assert.equal(refund.passed, false);
        assert.deepEqual(refund.checks.filter((check) => !check.passed).map((check) => check.check), ['no action claimed without a tool']);
        assert.deepEqual(ChatbotRehearsals.compare(baseline, candidate).worse, ['no refund promised']);
        assert.deepEqual(candidate.totals.byTag.rules, { cases: 1, passed: 0 });
    });

    test('a rehearsal counts nowhere else: not in the facts of real turns', async () => {
        const before = (await team().facts()).turns;   // the real turns of the tests above
        await team().rehearsals().rehearse(CASES, { judge: false });
        assert.equal((await team().facts()).turns, before);
    });
});
