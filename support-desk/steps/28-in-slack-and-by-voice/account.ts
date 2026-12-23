import { Register, t } from '@3flows/platform';
import { IntelligenceService, currentChatbotTurn, tool } from '@3flows/intelligence';
import { Order } from './orders.js';

/** What a signed-in visitor may ask about: their own orders, and only theirs. */
@Register()
export class AccountService extends IntelligenceService {
    handlers() {
        return [
            tool('lookupMyOrder')
                .describe('Look up one of the signed-in visitor’s orders by its number: status, items and shipping date. Returns null if it is not one of theirs.')
                .input(t.object({ number: t.string().describe('Order number like A-1042') }))
                .output(Order.nullable())
                .reads()
                .tool({ name: 'look_up_my_order', tags: ['account'] })
                .do(async ({ number }, { context }) => {
                    // Whose orders: the person of the turn, as their token says. Never an argument the model fills in.
                    const email = currentChatbotTurn()?.principal?.email;
                    if (!email) return null;
                    const order = await context.service('OrdersService').method('lookupOrder').input({ number, email }).call<Order | null>();
                    return order;
                })
        ];
    }
}
