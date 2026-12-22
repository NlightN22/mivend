import { describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';

import { RebateDocumentSubjectService } from '../../signed-documents/rebate-document-subject.service';

const ctx = {} as never;

function subject(covered: boolean, sees: 'yes' | 'no' | 'broken') {
    let hook: ((c: never, u: string, n: number) => Promise<boolean>) | undefined;
    const registry = {
        register: (_t: string, s: { canAccessContract: typeof hook }) =>
            (hook = s.canAccessContract),
    };
    const connection = { getRepository: () => ({ query: async () => (covered ? [1] : []) }) };
    const visibility = {
        assertAgreement: async () => {
            if (sees === 'no') throw new ForbiddenError();
            if (sees === 'broken') throw new Error('db down');
        },
    };
    new RebateDocumentSubjectService(
        connection as never,
        registry as never,
        visibility as never,
    ).onModuleInit();
    return hook!;
}

describe('a manager reaches the contract of an agreement of a partner they see', () => {
    it('allows a covered contract of a visible partner', async () => {
        expect(await subject(true, 'yes')(ctx, 'a', 1)).toBe(true);
    });

    it('refuses a partner the caller does not see (another manager) and a contract the agreement does not cover', async () => {
        expect(await subject(true, 'no')(ctx, 'a', 1)).toBe(false);
        expect(await subject(false, 'yes')(ctx, 'a', 1)).toBe(false);
    });

    it('does not turn a failure into a refusal', async () => {
        await expect(subject(true, 'broken')(ctx, 'a', 1)).rejects.toThrow('db down');
    });
});
