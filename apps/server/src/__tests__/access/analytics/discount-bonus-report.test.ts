import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import type { ActorKey } from '../seed/fixture-plan';

const QUERY = `query($input: DiscountBonusInput!) {
  discountBonusReport(input: $input) {
    state discountsState limitedToVisibleCustomers otherCurrencyRows
    total { revenueNet retroBonus discount }
    rows { dimensionId retroBonus discount }
  }
}`;
const LIST = `query { counterparties(options: { take: 100 }) { items { erpId } } }`;

interface Report {
    state: string;
    discountsState: string;
    total: { revenueNet: string; retroBonus: string; discount: string | null } | null;
    rows: Array<{ dimensionId: string; discount: string | null }>;
}

const input = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
    from: '2026-01-01T00:00:00Z',
    to: '2026-02-01T00:00:00Z',
    dimension: 'COUNTERPARTY',
    ...over,
});

// The analytics double answers each call with one row whose dimension id is the request it received.
async function report(
    token: string,
    over: Record<string, unknown> = {},
): Promise<{
    errors: string[];
    report: Report | null;
    request: { counterpartyIds: string[] } | null;
}> {
    const result = await admin<{ discountBonusReport: Report }>(token, QUERY, {
        input: input(over),
    });
    const asked = result.data?.discountBonusReport.rows[0];
    return {
        errors: result.errors ?? [],
        report: result.data?.discountBonusReport ?? null,
        request: asked ? (JSON.parse(asked.dimensionId) as { counterpartyIds: string[] }) : null,
    };
}

async function visibleErpIds(actor: ActorKey): Promise<string[]> {
    const result = await admin<{ counterparties: { items: Array<{ erpId: string }> } }>(
        await staffToken(actor),
        LIST,
    );
    return result.data!.counterparties.items.map(i => i.erpId).sort();
}

describe('discountBonusReport scope', () => {
    it.each<ActorKey>(['manager-a', 'manager-b', 'head-a', 'head-b'])(
        '%s asks the analytics service only for the customers they can see',
        async actor => {
            const { errors, report: body, request } = await report(await staffToken(actor));

            expect(errors).toEqual([]);
            expect(body!.state).toBe('OK');
            expect([...request!.counterpartyIds].sort()).toEqual(await visibleErpIds(actor));
        },
    );

    it.each<ActorKey | 'superadmin'>(['director', 'superadmin'])(
        '%s is not restricted to a customer list',
        async actor => {
            expect((await report(await staffToken(actor))).request!.counterpartyIds).toEqual([]);
        },
    );

    it('shows no discount figures while the discounts method is not wired', async () => {
        const { report: body } = await report(await staffToken('superadmin'));

        expect(body!.discountsState).toBe('NOT_CONFIGURED');
        expect(body!.total!.discount).toBeNull();
        expect(body!.rows.every(r => r.discount === null)).toBe(true);
    });

    it('is denied to a role without the analytics right', async () => {
        const { errors, report: body } = await report(await staffToken('operator-a'));

        expect(errors.length).toBeGreaterThan(0);
        expect(body).toBeNull();
    });

    it('returns no rows, not an unfiltered answer, for a partner the viewer cannot see', async () => {
        const {
            errors,
            report: body,
            request,
        } = await report(await staffToken('manager-a'), {
            partnerFilters: [{ ids: ['999999'] }],
        });

        expect(errors).toEqual([]);
        expect(body!.rows).toEqual([]);
        expect(request).toBeNull();
    });
});

describe('discountBonusReport custom roles', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const made: Array<{ role: string; admin: string }> = [];
    let root: string;
    const tokens: Record<string, string> = {};

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function actorWith(code: string, permissions: string[]): Promise<void> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        const email = `${code}-${randomUUID().slice(0, 8)}@access.test`;
        const admin = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Report',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        made.push({ role: role.createRole.id, admin: admin.createAdministrator.id });
        tokens[code] = await login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        await actorWith('discount-report-analytics', ['ReadAnalytics']);
        await actorWith('discount-report-partners-only', ['ReadPartners']);
        await actorWith('discount-report-both', ['ReadAnalytics', 'ReadPartners']);
    });

    afterAll(async () => {
        for (const m of made) {
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id: m.admin,
            });
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id: m.role });
        }
    });

    it('refuses the report to a role with the partners right but not the analytics right', async () => {
        const { errors } = await report(tokens['discount-report-partners-only']);

        expect(errors.join()).toMatch(DENIED);
    });

    it('lets the analytics right read the report by counterparty and brand', async () => {
        for (const dimension of ['COUNTERPARTY', 'BRAND']) {
            const { errors, report: body } = await report(tokens['discount-report-analytics'], {
                dimension,
            });

            expect(errors).toEqual([]);
            expect(body!.state).toBe('OK');
        }
    });

    it('refuses the partner breakdown and a partner filter without the partners right', async () => {
        const token = tokens['discount-report-analytics'];

        expect((await report(token, { dimension: 'PARTNER' })).errors.length).toBeGreaterThan(0);
        expect(
            (await report(token, { partnerFilters: [{ ids: ['1'] }] })).errors.length,
        ).toBeGreaterThan(0);
    });

    it('opens the partner breakdown with both rights', async () => {
        const { errors, report: body } = await report(tokens['discount-report-both'], {
            dimension: 'PARTNER',
        });

        expect(errors).toEqual([]);
        expect(body!.state).toBe('OK');
    });
});
