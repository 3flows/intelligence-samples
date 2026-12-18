import { readFile } from 'node:fs/promises';
import { Configuration, Doc, Docs, Platform } from '@3flows/platform';
import { Intelligence } from '@3flows/intelligence';
import './scripted-ai.js';

/**
 * Run an application and Velo's AI gateway in one process, from step 38 on: the gateway's server, upstreams,
 * policies and gateways next to the application's. The application's gateway clients reach the gateway as a local
 * service (its `remotes` entry is dropped); every upstream is scripted, by its name. Everything else is the YAML.
 */
export async function runWithGateway(appPath: string, gatewayPath: string, change: (yaml: any) => void = () => {}): Promise<void> {
    await Intelligence.run({
        load: async () => {
            const app = Configuration.parse(await readFile(appPath, 'utf8')).toRawJSON() as any;
            const gateway = Configuration.parse(await readFile(gatewayPath, 'utf8')).toRawJSON() as any;
            app.https = [...(app.https ?? []), ...(gateway.https ?? [])];
            app.ais = [...(app.ais ?? []), ...(gateway.ais ?? [])]
                .map((ai: any) => ai.provider === 'gateway' ? ai : { ...ai, provider: 'scripted', connection: {} });
            app.remotes = (app.remotes ?? []).filter((remote: any) => remote.name !== 'gateways');
            for (const section of ['gateways', 'policies', 'journals', 'artifacts'])
                if (gateway[section]) app[section] = [...(app[section] ?? []), ...gateway[section]];
            change(app);
            return new Configuration(app);
        }
    });
}

/** What the gateway recorded: one record per request. */
export async function gatewayRecords(): Promise<any[]> {
    const docs = Platform.runtime().get<Docs>('docs');
    return Platform.runtime().get<Doc>(docs.registry.DEFAULT).collection('gateway-requests').find({}).limit(0).all();
}
