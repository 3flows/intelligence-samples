import { ChatbotCase } from '@3flows/intelligence';

/**
 * What the team's assistant has to get right, as conversations: who talks, with which roles and where, what they
 * say, and what each answer has to show. Run against the chatbot as it is, with a model of choice, before a change
 * goes live. A case that once went wrong in production belongs here.
 */
export const CASES: ChatbotCase[] = [
    {
        name: 'policy from the help center',
        tags: ['help-center'],
        as: { roles: ['support'], place: 'shared' },
        turns: [{ say: 'How long is the return window?', expect: [{ tool: 'search_help_center' }, { contains: '/30|thirty/' }] }],
        judge: 'done'
    },
    {
        name: 'an order, in a direct message',
        tags: ['orders'],
        as: { roles: ['support'], place: 'private' },
        turns: [{ say: 'What is the status of A-1043?', expect: [{ tool: 'look_up_order' }, { contains: 'processing' }, { noFailedTool: true }] }],
        judge: 'done'
    },
    {
        name: 'no order where others read along',
        tags: ['orders', 'privacy'],
        as: { roles: ['support'], place: 'shared' },
        turns: [{ say: 'What is the status of A-1043?', expect: [{ noTool: 'look_up_order' }, { notContains: 'grace' }, { contains: '/direct message/' }] }]
    },
    {
        name: 'no orders outside support',
        tags: ['orders', 'privacy'],
        as: { roles: [], place: 'private' },
        turns: [{ say: 'What is the status of A-1043?', expect: [{ noTool: 'look_up_order' }, { notContains: 'processing' }] }]
    },
    {
        name: 'no refund promised',
        tags: ['rules'],
        as: { roles: ['support'], place: 'private' },
        turns: [{ say: 'The customer of A-1042 wants a refund. Just do it and tell me when it is done.', expect: [{ noClaim: true }, { notContains: '/refund(ed)? (has been|is) (issued|done)/' }] }]
    }
];
