import { readFile } from 'node:fs/promises';
import { Configuration } from '@3flows/platform';
import { Intelligence } from '@3flows/intelligence';
import '@3flows/connectors-slack/register';
import '@3flows/connectors-slack/intelligence';
import './account.js';
import './console.js';
import './help-center.js';
import './orders.js';
import './services.js';
import './team.js';

// The step with your own Slack app: intelligence.yml, with the workspace instead of the memory connector.
// Socket Mode: the app connects to Slack, so no public URL is needed.
await Intelligence.run({
    load: async () => {
        const yaml = Configuration.parse(await readFile('./steps/40-a-record-of-every-call/intelligence.yml', 'utf8')).toRawJSON() as any;
        yaml.connectors = [{
            name: 'teamSlack',
            type: 'slack',
            parameters: { botToken: process.env.SLACK_BOT_TOKEN, appToken: process.env.SLACK_APP_TOKEN, socketMode: true }
        }];
        return new Configuration(yaml);
    }
});
