import { readFile } from 'node:fs/promises';
import { Configuration } from '@3flows/platform';
import { Intelligence } from '@3flows/intelligence';
import './scripted-ai.js';

/** Run the app with the given YAML, but with every AI replaced by the scripted provider. */
export async function runOffline(path: string): Promise<void> {
    await Intelligence.run({
        load: async () => {
            const yaml = Configuration.parse(await readFile(path, 'utf8')).toRawJSON() as any;   // toJSON() would redact the secrets
            // A gateway client stays one: it calls a gateway, whose upstreams are scripted in turn (see gateway.ts).
            yaml.ais = (yaml.ais ?? []).map((ai: any) => ai.provider === 'gateway' ? ai : { ...ai, provider: 'scripted', connection: {} });
            return new Configuration(yaml);
        }
    });
}
