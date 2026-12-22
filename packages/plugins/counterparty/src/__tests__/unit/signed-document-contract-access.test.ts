import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { SignedDocumentAttachGuard } from '../../signed-documents/signed-document-attach.guard';
import { SignedDocumentSubjectRegistry } from '../../signed-documents/signed-document-subject.registry';

const ctx = {} as RequestContext;
const AGREEMENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function guard(types: string[], canAccess: boolean | null) {
    const registry = new SignedDocumentSubjectRegistry();
    registry.register('rebate-agreement', {
        canAttach: async () => true,
        ...(canAccess === null ? {} : { canAccessContract: async () => canAccess }),
    });
    const documents = { objectTypesFor: async () => types };
    return new SignedDocumentAttachGuard(documents as never, registry);
}

const input = (over: Record<string, unknown> = {}) => ({
    kind: 'supplementary-agreement',
    contractId: 5,
    subjectType: 'rebate-agreement',
    subjectUuid: AGREEMENT,
    ...over,
});

describe('a signed document reaches a contract through its object', () => {
    it('grants only when the kind is required by the type and the object says the caller may', async () => {
        expect(await guard(['rebate-agreement'], true).grantsContractAccess(ctx, input())).toBe(
            true,
        );
        expect(await guard(['rebate-agreement'], false).grantsContractAccess(ctx, input())).toBe(
            false,
        );
    });

    it('never grants a kind no object type requires, a foreign type, a bad uuid, a missing object or a subject without the hook', async () => {
        const g = guard(['rebate-agreement'], true);
        expect(await guard([], true).grantsContractAccess(ctx, input({ kind: 'scan' }))).toBe(
            false,
        );
        expect(await guard(['other'], true).grantsContractAccess(ctx, input())).toBe(false);
        expect(await g.grantsContractAccess(ctx, input({ subjectUuid: 'nope' }))).toBe(false);
        expect(await g.grantsContractAccess(ctx, input({ subjectUuid: null }))).toBe(false);
        expect(await guard(['rebate-agreement'], null).grantsContractAccess(ctx, input())).toBe(
            false,
        );
    });
});
