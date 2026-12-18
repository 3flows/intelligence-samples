import { Intelligence } from '@3flows/intelligence';
// The Slack connector, and its adapter for chatbot channels.
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';

await Intelligence.run('./steps/34-confirm-before-acting/intelligence.production.yml');
