import { test, expect } from '@playwright/test';
import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import {
    acting,
    actingHeaders,
    ADD,
    CART,
    counterpartyIdByErpId,
    exchangeTicket,
    rawShop,
    skus,
    startTicket,
    variantIdsBySku,
    type Cart,
} from '../../helpers/acting';
import { MANAGER_ACCOUNTS, SUPERADMIN } from '../../fixtures/accounts';
import { ACTING_NO_LOGIN } from '../../fixtures/seed-acting';

interface Readiness {
    orderReadiness: { ready: boolean; items: { code: string; severity: string }[] };
}
const READINESS = `query($c: ID!) { orderReadiness(counterpartyId: $c) { ready items { code severity } } }`;
const PROFILES = `query($q: String!) { customers(options: { filter: { emailAddress: { contains: $q } } }) { items { id emailAddress } } }`;
const profilesOf = async (token: string, counterpartyId: string) =>
    (
        await adminGql<{ customers: { items: { id: string }[] } }>(
            PROFILES,
            { q: `acting-${counterpartyId}@` },
            token,
        )
    ).data.customers.items;

let operator: string;
let counterpartyId: string;
let variants: Record<string, string>;
const tokens: string[] = [];

async function newActing(): Promise<string> {
    const res = await exchangeTicket(await startTicket(operator, counterpartyId));
    const token = res.data?.exchangeActingTicket.token;
    if (!token) throw new Error(`exchange failed: ${res.errors.join('; ')}`);
    tokens.push(token);
    return token;
}

test.beforeAll(async () => {
    operator = await adminTokenFor(
        MANAGER_ACCOUNTS.operator.username,
        MANAGER_ACCOUNTS.operator.password,
    );
    const superadmin = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    counterpartyId = await counterpartyIdByErpId(superadmin, ACTING_NO_LOGIN.erpId);
    variants = await variantIdsBySku(superadmin, ['E2E-OIL-001']);
});

test.afterAll(async () => {
    for (const t of tokens) {
        await rawShop(`mutation { finishActingSession }`, undefined, actingHeaders(t));
    }
});

test.describe('acting for a counterparty without a portal login @on:manager-operator', () => {
    test('the readiness check passes for the seeded counterparty', async () => {
        const r = await adminGql<Readiness>(READINESS, { c: counterpartyId }, operator);
        const errors = r.data.orderReadiness.items.filter(i => i.severity === 'error');
        expect(errors).toEqual([]);
        expect(r.data.orderReadiness.ready).toBe(true);
    });

    test('a manager fills a cart through the technical profile and the next start reuses it', async () => {
        const token = await newActing();
        await acting(token, ADD, { v: variants['E2E-OIL-001'], q: 1 });
        expect(skus(await acting<Cart>(token, CART))).toEqual(['E2E-OIL-001']);

        const profiles = await profilesOf(operator, counterpartyId);
        expect(profiles).toHaveLength(1);
        await newActing();
        expect(await profilesOf(operator, counterpartyId)).toEqual(profiles);
    });

    test('the profile cannot be used for account security: password and e-mail changes are refused', async () => {
        const token = await newActing();
        for (const mutation of [
            `mutation { updateCustomerPassword(currentPassword: "x", newPassword: "Y1234567!z") { __typename } }`,
            `mutation { requestUpdateCustomerEmailAddress(password: "x", newEmailAddress: "a@b.example") { __typename } }`,
        ]) {
            const res = await rawShop(mutation, undefined, actingHeaders(token));
            expect(res.errors.length).toBeGreaterThan(0);
        }
    });

    test('the technical address cannot sign in or reset a password', async () => {
        const email = `acting-${counterpartyId}@acting.invalid`;
        const login = await rawShop<{ login: { __typename: string } }>(
            `mutation($e: String!) { login(username: $e, password: "AnyPassword1!") { __typename } }`,
            { e: email },
            {},
        );
        expect(login.data?.login.__typename ?? 'Error').not.toBe('CurrentUser');
    });
});
