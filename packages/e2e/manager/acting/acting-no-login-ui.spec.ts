import { test, expect } from '@playwright/test';
import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { acting, actingToken, counterpartyIdByErpId } from '../../helpers/acting';
import { MANAGER_ACCOUNTS, SUPERADMIN } from '../../fixtures/accounts';
import { E2E_OTHER_COUNTERPARTY_ID } from '../../fixtures/seed';
import { ACTING_NO_LOGIN } from '../../fixtures/seed-acting';

const STOREFRONT = process.env.STOREFRONT_URL ?? 'http://localhost:5173';
const ADD_BTN = /^\+\s*Add$|^Add to cart$/;

let operator: string;
let readyId: string;
let notReadyId: string;

async function emptyActingCart(): Promise<void> {
    const token = await actingToken(operator, readyId);
    await acting(token, `mutation { removeAllOrderLines { __typename } }`);
    await acting(token, `mutation { finishActingSession }`);
}

test.beforeAll(async () => {
    operator = await adminTokenFor(
        MANAGER_ACCOUNTS.operator.username,
        MANAGER_ACCOUNTS.operator.password,
    );
    const superadmin = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    readyId = await counterpartyIdByErpId(superadmin, ACTING_NO_LOGIN.erpId);
    notReadyId = await counterpartyIdByErpId(superadmin, E2E_OTHER_COUNTERPARTY_ID);
});

test.afterAll(async () => {
    await emptyActingCart();
});

test.describe('acting for a counterparty without a portal login from the manager card (#506) @on:manager-operator', () => {
    test('the card shows a clean readiness list; the storefront opens without a login, hides the login address and account security, and takes a cart item', async ({
        page,
    }) => {
        test.setTimeout(90_000);
        await page.goto(`/customers/${readyId}`);
        const readiness = page.getByTestId('order-readiness');
        await expect(readiness.getByTestId('order-readiness-summary')).toBeVisible();
        await expect(readiness.getByTestId('order-readiness-errors')).toHaveCount(0);
        const start = page.getByRole('button', { name: 'Act as counterparty' });
        await expect(start).toBeEnabled();

        const popupPromise = page.waitForEvent('popup');
        await start.click();
        const store = await popupPromise;
        await store.waitForURL(
            url => url.origin === new URL(STOREFRONT).origin && !url.pathname.startsWith('/acting'),
            { timeout: 20000 },
        );
        await expect(store).not.toHaveURL(/\/login/);

        await store.goto(`${STOREFRONT}/account/settings`);
        await expect(store).not.toHaveURL(/\/login/);
        await expect(store.getByRole('heading', { name: 'Profile' })).toBeVisible();
        await expect(store.getByText('Email is your login')).toHaveCount(0);
        await expect(store.getByText(/@acting\.invalid/)).toHaveCount(0);
        await expect(store.getByRole('heading', { name: 'Security' })).toHaveCount(0);
        await expect(store.getByRole('heading', { name: 'Sign out' })).toHaveCount(0);

        await store.goto(`${STOREFRONT}/catalog`);
        await expect(store.locator('.mv-product-row, .mv-product-card').first()).toBeVisible({
            timeout: 15000,
        });
        const added = store.waitForResponse(
            r =>
                r.url().includes('/shop-api') &&
                (r.request().postData() ?? '').includes('addItemToOrder'),
        );
        await store.getByRole('button', { name: ADD_BTN }).first().click();
        const addBody = (await (await added).json()) as {
            data: { addItemToOrder: { __typename: string; lines?: unknown[] } };
        };
        expect(addBody.data.addItemToOrder.__typename).toBe('Order');
        expect(addBody.data.addItemToOrder.lines).toHaveLength(1);
        await store.goto(`${STOREFRONT}/checkout`);
        await expect(store).not.toHaveURL(/\/(login|cart)$/);
        await expect(store.getByRole('button', { name: /^(Place order|Pay .*→)/ })).toBeVisible({
            timeout: 15000,
        });

        // The popup closes itself once the session ends, so the body is read inside the route.
        let finishBody = null as { data: { finishActingSession: boolean } } | null;
        await store.context().route('**/shop-api*', async route => {
            if (!(route.request().postData() ?? '').includes('finishActingSession')) {
                await route.fallback();
                return;
            }
            const response = await route.fetch();
            finishBody = (await response.json()) as { data: { finishActingSession: boolean } };
            await route.fulfill({ response });
        });
        await store
            .getByRole('button', { name: /Account/ })
            .first()
            .click();
        await store.getByText('Sign out', { exact: true }).first().click();
        await expect.poll(() => finishBody !== null, { timeout: 15000 }).toBe(true);
        expect(finishBody?.data.finishActingSession).toBe(true);
        await store.close();
    });

    test('a counterparty with no usable contract blocks the start', async ({ page }) => {
        await page.goto(`/customers/${notReadyId}`);
        const errors = page.getByTestId('order-readiness-errors');
        await expect(errors).toBeVisible({ timeout: 20000 });
        await expect(errors).toContainText('no contract an order can be placed under');
        await expect(page.getByRole('button', { name: 'Act as counterparty' })).toBeDisabled();

        const outcome = await adminGql<{ startActingSession: { ticket: string } | null }>(
            `mutation($c: ID!) { startActingSession(counterpartyId: $c) { ticket } }`,
            { c: notReadyId },
            operator,
        ).then(
            () => 'started',
            (e: unknown) => String(e),
        );
        expect(outcome).toContain('ORDER_NOT_READY');
    });
});
