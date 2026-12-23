import { Register, t } from '@3flows/platform';
import { IntelligenceService, SkillLibrary, currentChatbotTurn, tool } from '@3flows/intelligence';

// The warehouse team's skill group: its own process, its own release, its own data. It knows nothing of the
// desk: what it learns of a turn (who asks, where) comes with each call, signed by the desk's assistant.

export const Parcel = t.object({ order: t.string(), carrier: t.string(), status: t.string(), lastScan: t.string().nullable() });
export type Parcel = t.infer<typeof Parcel>;

/** The warehouse's own records. A real group would ask the carrier. */
const PARCELS: Record<string, Parcel> = {
    'A-1042': { order: 'A-1042', carrier: 'DHL', status: 'in transit', lastScan: 'Leipzig hub, 2025-05-03 07:12' },
    'A-1044': { order: 'A-1044', carrier: 'DPD', status: 'delivered', lastScan: 'Handed to the customer, 2025-04-12 14:30' }
};

/** Who asked, and where: what the tool saw of its turns. For the step's test. */
export const seen: Array<{ subject?: string; roles?: string[]; place?: string; chatbot?: string }> = [];

@Register()
export class ShippingService extends IntelligenceService {
    handlers() {
        return [
            tool('trackParcel')
                .describe('Where the parcel of an order is: carrier, status and the last scan. null if it has not been shipped.')
                .input(t.object({ order: t.string().describe('Order number like A-1042') }))
                .output(Parcel.nullable())
                .reads()
                .tool({ name: 'track_parcel', tags: ['shipping'] })
                .do(async ({ order }) => {
                    // The same turn as in the desk's process: the person, their roles, the place.
                    const turn = currentChatbotTurn();
                    seen.push({ subject: turn?.principal?.subject, roles: turn?.principal?.roles, place: turn?.place, chatbot: turn?.chatbot });
                    if (!turn?.principal?.roles.includes('support')) return null;
                    return PARCELS[order] ?? null;
                })
        ];
    }
}

/** The group's skill, described to whoever asks (`IntelligenceSkillsService`, `skills.describe`). */
SkillLibrary.define({
    name: 'shipping',
    version: '1.0.0',
    description: 'Where parcels are, from the warehouse',
    instructions: ['For where a parcel is, track it by its order number. Give the carrier and the last scan; never guess a delivery date.'],
    // Its tools are called where the group runs, over JSON-RPC, with the turn signed along.
    tools: [{ service: 'ShippingService', prefer: 'remote' }]
});
