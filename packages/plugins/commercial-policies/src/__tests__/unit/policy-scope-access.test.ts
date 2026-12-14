import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { PolicyScopeAccess } from '../../policy-scope-access';
import type { PolicyDraftScope } from '../../policy-validate';
import type { PolicyScope } from '../../types';

const access = new PolicyScopeAccess({} as never, {} as never, {} as never);
const ctx = (allowed: boolean): RequestContext =>
    ({ userHasPermissions: () => allowed }) as unknown as RequestContext;

const saved: PolicyScope = {
    customers: { kind: 'partners', refs: [{ id: 'p1', label: 'One' }] },
    products: { kind: 'facet-values', refs: [{ id: '5', label: 'Five' }] },
};
const draft = (over: Partial<PolicyDraftScope> = {}): PolicyDraftScope => ({
    customerKind: 'partners',
    customerIds: ['p1'],
    productKind: 'facet-values',
    facetValueIds: ['5'],
    ...over,
});

describe('PolicyScopeAccess without the directory rights', () => {
    it('keeps the saved entries and allows removing them', async () => {
        await expect(access.assertMaySave(ctx(false), draft(), saved)).resolves.toBeUndefined();
        await expect(
            access.assertMaySave(
                ctx(false),
                draft({ customerKind: 'all', customerIds: [], facetValueIds: [] }),
                saved,
            ),
        ).resolves.toBeUndefined();
    });

    it.each([
        ['an added partner', draft({ customerIds: ['p1', 'p2'] })],
        ['an added property value', draft({ facetValueIds: ['5', '6'] })],
        ['a saved id under another kind', draft({ customerKind: 'counterparty-groups' })],
    ])('refuses %s', async (_name, scope) => {
        await expect(access.assertMaySave(ctx(false), scope, saved)).rejects.toThrow(
            'SCOPE_REFUSED',
        );
    });

    it('refuses every id of a new policy', async () => {
        await expect(access.assertMaySave(ctx(false), draft())).rejects.toThrow('SCOPE_REFUSED');
    });
});
