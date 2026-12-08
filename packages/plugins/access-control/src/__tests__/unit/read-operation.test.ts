import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { isReadRequest } from '../../read-operation';

const ctxOf = (body: unknown): RequestContext => ({ req: { body } }) as unknown as RequestContext;

describe('isReadRequest', () => {
    it('is true for queries only, anonymous or named', () => {
        expect(isReadRequest(ctxOf({ query: '{ a }' }))).toBe(true);
        expect(isReadRequest(ctxOf({ query: 'query A { a } query B { b }' }))).toBe(true);
        expect(isReadRequest(ctxOf([{ query: '{ a }' }, { query: '{ b }' }]))).toBe(true);
    });

    it('is false for a mutation, a subscription, a persisted query, a bad document and no request', () => {
        expect(isReadRequest(ctxOf({ query: 'mutation { a }' }))).toBe(false);
        expect(isReadRequest(ctxOf({ query: 'subscription { a }' }))).toBe(false);
        expect(isReadRequest(ctxOf({ query: 'query A { a } mutation B { b }' }))).toBe(false);
        expect(isReadRequest(ctxOf({ extensions: { persistedQuery: {} } }))).toBe(false);
        expect(isReadRequest(ctxOf({ query: '{ oops' }))).toBe(false);
        expect(isReadRequest(ctxOf([]))).toBe(false);
        expect(isReadRequest({} as RequestContext)).toBe(false);
    });

    it('does not read a string argument named mutation as an operation', () => {
        expect(isReadRequest(ctxOf({ query: '{ a(x: "mutation { b }") }' }))).toBe(true);
    });
});
