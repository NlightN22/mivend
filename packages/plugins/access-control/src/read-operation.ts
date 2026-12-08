import { parse, Kind } from 'graphql';
import type { RequestContext } from '@vendure/core';

const cache = new WeakMap<RequestContext, boolean>();

interface GraphqlBody {
    query?: unknown;
}

function onlyQueries(body: unknown): boolean {
    const items = Array.isArray(body) ? body : [body];
    if (items.length === 0) return false;
    return items.every(item => {
        const query = (item as GraphqlBody | null)?.query;
        if (typeof query !== 'string') return false;
        const operations = parse(query).definitions.filter(
            d => d.kind === Kind.OPERATION_DEFINITION,
        );
        return operations.length > 0 && operations.every(d => d.operation === 'query');
    });
}

// True only for a GraphQL request made of queries: a mutation, a job or any request we cannot read is not a read (fail closed).
export function isReadRequest(ctx: RequestContext): boolean {
    const known = cache.get(ctx);
    if (known !== undefined) return known;
    let result = false;
    try {
        result = onlyQueries((ctx.req as { body?: unknown } | undefined)?.body);
    } catch {
        result = false;
    }
    cache.set(ctx, result);
    return result;
}
