import assert from 'node:assert/strict';
import { createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, describe, test } from 'node:test';
import { Platform } from '@3flows/platform';
import { AIChatRequest, Intelligence, IntelligenceChatbotDomain } from '@3flows/intelligence';
import { runOffline } from '../_shared/offline.js';
import { ScriptedAI } from '../_shared/scripted-ai.js';
import { API, post } from '../_shared/test-helpers.js';

const SHOP = 'http://127.0.0.1:3001/shop';
const MY_SHOP = 'http://127.0.0.1:3002/my-shop';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';

const { articles } = JSON.parse(await readFile('./steps/27-who-a-turn-is-for/articles.json', 'utf8'));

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

const toolsOf = (request: AIChatRequest) => request.tools?.map((tool) => tool.name).sort();
const looksUp = (number: string) => (request: AIChatRequest) => request.messages.at(-1)?.role === 'tool'
    ? `Order ${number}: ${String(request.messages.at(-1)!.content)}`
    : { text: '', toolCalls: [{ id: 'call-1', name: 'look_up_my_order', arguments: { number } }] };

before(async () => {
    await runOffline('./steps/27-who-a-turn-is-for/intelligence.yml');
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
