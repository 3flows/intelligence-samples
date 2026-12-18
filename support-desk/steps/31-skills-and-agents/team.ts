import { Register, t } from '@3flows/platform';
import { ChatbotPrincipals, IntelligenceService, currentChatbotTurn, tool } from '@3flows/intelligence';
import { Order } from './orders.js';
import { StoredTicket } from './services.js';
import { Topic } from './triage.js';

/**
 * Who is on the support team, and the company's domain. In production this comes from your directory (the identity
 * provider's groups); here it is a list, so that the step runs on its own. With your own Slack app, set
 * SUPPORT_TEAM=you@your-company.com and TEAM_DOMAIN=your-company.com.
 */
export const SUPPORT_TEAM = new Set((process.env.SUPPORT_TEAM ?? 'mia@velo.example,linus@velo.example').toLowerCase().split(','));
const TEAM_DOMAIN = `@${process.env.TEAM_DOMAIN ?? 'velo.example'}`;

/**
 * Who a turn is for. Over HTTP the token decides, as in step 27. In Slack there is no token: the workspace says who
 * wrote, by the address it has for them. Velo's workspace is the company's own, and only colleagues are in it, so the
 * desk trusts that address (`confirmed`) and gives the support team its role.
 */
ChatbotPrincipals.resolve(({ channel, actor, fromToken }) => {
    if (channel?.type !== 'connector') return fromToken;
    const email = actor?.email?.toLowerCase();
    if (!actor?.externalId || !email?.endsWith(TEAM_DOMAIN)) return undefined;   // a guest, or no address: nobody
    return {
        subject: `slack:${actor.externalId}`,
        email,
        ...(actor.displayName ? { name: actor.displayName } : {}),
        roles: SUPPORT_TEAM.has(email) ? ['support'] : [],
        verified: 'confirmed'
    };
});

/** Whether the turn is for the support team, where nobody reads along. A task's turns are those of whoever started it. */
const forTheTeam = () => {
    const turn = currentChatbotTurn();
    return Boolean(turn?.principal?.roles.includes('support') && turn.place === 'private');
};

/** A ticket as the team's assistant sees it: enough to follow it up, nothing more. */
const TicketLine = t.object({
    id: t.string(),
    email: t.string(),
    subject: t.string(),
    status: t.string(),
    orderNumber: t.string().nullable(),
    summary: t.string().nullable()
});

/** What the team may look up: tickets, and any order by its number. Only for the support team, and only where nobody reads along. */
@Register()
export class TeamService extends IntelligenceService {
    handlers = () => [
        tool('lookupAnyOrder', t.object({ number: t.string().describe('Order number like A-1042') }), Order.nullable(), async ({ number }, trigger) => {
            // The skill's condition is the first lock; this is the second. The turn, not the model, says who asks, and where.
            if (!forTheTeam()) return trigger.ok(null);
            await trigger.ok((await trigger.context.doc().collection('orders').by(number).get<Order>()) ?? null);
        }, {
            name: 'look_up_order',
            description: 'Look up any customer order by its number: customer, status, items and shipping date.',
            readOnly: true,
            tags: ['team']
        }),

        tool('listTickets', t.object({ topic: Topic.optional().describe('Only tickets about this topic') }), t.array(TicketLine), async ({ topic }, trigger) => {
            if (!forTheTeam()) return trigger.ok([]);
            const tickets = await trigger.context.doc().collection('tickets').find({}).limit(0).all<StoredTicket>();
            await trigger.ok(tickets
                .filter((ticket) => !topic || ticket.triage?.topics.includes(topic))
                .map((ticket) => ({
                    id: ticket.id,
                    email: ticket.email,
                    subject: ticket.subject,
                    status: ticket.status,
                    orderNumber: ticket.triage?.orderNumber ?? null,
                    summary: ticket.triage?.summary ?? null
                })));
        }, {
            name: 'list_tickets',
            description: 'List the support tickets, optionally only those about a topic: id, customer email, subject, status, order number and summary.',
            readOnly: true,
            tags: ['team']
        })
    ];
}
