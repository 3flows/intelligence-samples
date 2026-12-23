import { Register, t } from '@3flows/platform';
import { IntelligenceService, handler } from '@3flows/intelligence';

export const Ticket = t.object({
    email: t.string(),
    subject: t.string(),
    body: t.string()
});

export const Reply = t.object({ reply: t.string() });

@Register()
export class SupportService extends IntelligenceService {
    handlers() {
        return [
            handler('ask')
                .input(t.object({ question: t.string() }))
                .output(t.object({ answer: t.string() }))
                .changes()
                .do(async ({ question }, { context }) => {
                    const answer = await context.inference().chat().question(question).answer();
                    return { answer: answer.text ?? '' };
                }),
    
            handler('draftReply')
                .input(Ticket)
                .output(Reply)
                .changes()
                .do(async (ticket, { context }) => {
                    const { inference } = context;
    
                    const answer = await inference()
                        .chat()
                        // Policy lives in YAML now: the reviewed, versioned prompt support.reply.
                        .prompt('support.reply', { shop: 'Velo' })
                        .with(ticket)
                        .question('Draft a reply to this ticket.')
                        .answer();
    
                    return { reply: answer.text ?? '' };
                })
        ];
    }
}
