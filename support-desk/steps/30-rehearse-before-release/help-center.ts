import { Register, t } from '@3flows/platform';
import { IntelligenceServiceContext, IntelligenceService, handler, tool } from '@3flows/intelligence';

export const Article = t.object({ id: t.string(), title: t.string(), body: t.string() });
export type Article = t.infer<typeof Article>;

export const Passage = t.object({ id: t.string(), articleId: t.string(), title: t.string(), text: t.string() });
export type Passage = t.infer<typeof Passage>;

export const SearchQuery = t.object({ query: t.string(), limit: t.number().optional() });

/** The bridge between Intelligence and the platform's vector store: text in, vector out. */
export const embedder = (context: Pick<IntelligenceServiceContext, 'inference'>) => async (text: string): Promise<number[]> =>
    (await context.inference().embedding().with(text).embed()).vector!;

/** One passage per paragraph, so every vector means one thing. */
export function passagesOf(article: Article): Passage[] {
    return article.body.split(/\n\s*\n/).map((text, index) => ({
        id: `${article.id}#${index}`,
        articleId: article.id,
        title: article.title,
        text: text.trim()
    }));
}

/** A vector hit as a passage. */
function toPassage(hit: { id: string; text: string; metadata?: Record<string, string> }): Passage {
    return { id: hit.id, articleId: hit.metadata?.articleId ?? '', title: hit.metadata?.title ?? '', text: hit.text };
}

@Register()
export class HelpCenterService extends IntelligenceService {
    handlers() {
        return [
            handler('importArticles')
                .input(t.object({ articles: t.array(Article) }))
                .output(t.object({ passages: t.number() }))
                .changes()
                .do(async ({ articles }, { context }) => {
                    const passages = articles.flatMap(passagesOf);
                    await context.vector().index('help-center')
                        .documents(passages.map(({ id, articleId, title, text }) => ({
                            id,
                            text: `${title}\n${text}`,   // the title gives every passage its context
                            metadata: { articleId, title }
                        })))
                        .embedding(embedder(context))
                        .put();
                    return { passages: passages.length };
                }),
    
            // A tool is a handler with a description for the model. Whoever is given this service's tools gets this one.
            tool('searchArticles')
                .describe('Search the Velo help center: returns, shipping, assembly, sizes and care. Returns the most relevant passages with the title of their article.')
                .input(SearchQuery)
                .output(t.array(Passage))
                .reads()
                .tool({ name: 'search_help_center', tags: ['public'] })
                .do(async ({ query, limit = 5 }, { context }) => {
                    // Retrieve many, fast and approximate ...
                    const candidates = await context.vector().index('help-center')
                        .query(query)
                        .embedding(embedder(context))
                        .limit(limit * 3)
                        .find();
                    if (!candidates.length) return [];   // nothing to rank: the reranker rejects an empty list
    
                    // ... then let the reranker read question and candidates together, and keep the best.
                    const ranked = await context.inference()
                        .reranker()
                        .query(query)
                        .with(candidates, { text: (candidate) => candidate.text, id: (candidate) => candidate.id })
                        .topK(limit)
                        .rerank();
    
                    return ranked.results.map(({ index }) => toPassage(candidates[index]));
                })
        ];
    }
}
