import { randomUUID } from 'node:crypto';
import { Register, t } from '@3flows/platform';
import { IntelligenceService, handler } from '@3flows/intelligence';
import { Department, Triage, triage } from './triage.js';

export const Ticket = t.object({
    email: t.string(),
    subject: t.string(),
    body: t.string()
});

// The ticket keeps this shape from here on. What the model finds out lives under `triage`.
export const StoredTicket = Ticket.extend({ id: t.string(), triage: Triage });
export type StoredTicket = t.infer<typeof StoredTicket>;

@Register()
export class SupportService extends IntelligenceService {
    handlers() {
        return [
            handler('draftReply')
                .input(Ticket)
                .output(t.object({ reply: t.string() }))
                .changes()
                .do(async (ticket, { context }) => {
                    const answer = await context.inference()
                        .chat()
                        .prompt('support.reply', { shop: 'Velo' })
                        .with(ticket)
                        .question('Draft a reply to this ticket.')
                        .answer();
                    return { reply: answer.text ?? '' };
                }),
    
            handler('createTicket')
                .input(Ticket)
                .output(StoredTicket)
                .changes()
                .do(async (ticket, { context }) => {
                    // The model decides what the ticket means ...
                    const stored: StoredTicket = { id: randomUUID(), ...ticket, triage: await triage(context, ticket) };
                    // ... the code decides what happens with it.
                    await context.doc().collection('tickets').by(stored.id).set(stored);
                    return stored;
                }),
    
            handler('getTicket')
                .input(t.object({ id: t.string() }))
                .output(StoredTicket)
                .reads()
                .errors({ NOT_FOUND: 404 })
                .do(async ({ id }, { context, fail }) => {
                    const ticket = await context.doc().collection('tickets').by(id).get<StoredTicket>();
                    return ticket ?? fail('NOT_FOUND', `Ticket ${id} not found`);
                }),
    
            handler('topicReport')
                .input(t.object({}).optional())
                .output(t.record(t.string(), t.number()))
                .changes()
                .do(async (_input, { context }) => {
                    const tickets = await context.doc().collection('tickets').find({}).all<StoredTicket>();
                    const counts: Record<string, number> = {};
                    for (const topic of tickets.flatMap((ticket) => ticket.triage.topics)) counts[topic] = (counts[topic] ?? 0) + 1;
                    return counts;
                }),
    
            // Business rule at work: a department's tickets, high priority first.
            handler('queue')
                .input(t.object({ department: Department }))
                .output(t.array(StoredTicket))
                .changes()
                .do(async ({ department }, { context }) => {
                    const tickets = await context.doc().collection('tickets').find({ 'triage.department': department }).all<StoredTicket>();
                    return tickets.sort((a, b) => Number(b.triage.priority === 'high') - Number(a.triage.priority === 'high'));
                })
        ];
    }
}
