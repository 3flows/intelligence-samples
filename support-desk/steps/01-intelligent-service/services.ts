import { Register, t } from '@3flows/platform';
import { IntelligenceService, handler } from '@3flows/intelligence';

@Register()
export class SupportService extends IntelligenceService {
    handlers() {
        return [
            handler('ask')
                .input(t.object({ question: t.string() }))
                .output(t.object({ answer: t.string() }))
                .changes()
                .do(async ({ question }, { context }) => {
                    const { inference } = context;
                    const answer = await inference().chat().question(question).answer();
                    return { answer: answer.text ?? '' };
                })
        ];
    }
}
