import { test, expect, type Page } from '@playwright/test';
import {
    actingCandidates,
    addFirstAvailable,
    endActing,
    findReadyCounterparty,
    openManagerPage,
    placeActedOrder,
    startActing,
} from './acting-placement';
import { loadContourEnv } from './contour-env';
import { placedOrder, waitForErpAnswer, waitForOrder, waitForPublished } from './erp-wait';
import { cancelRunOrders } from './run-cleanup';
import { readRun } from './run-state';

test.describe.configure({ timeout: 40 * 60_000 });

let staff: Page | undefined;
let store: Page | undefined;

test.afterAll(async () => {
    await endActing(store as Page).catch(() => undefined);
    await staff?.context().close();
    expect(await cancelRunOrders()).toEqual([]);
});

test('7: a manager places an order for a counterparty without a portal login by acting; the ERP status shows in the manager order card', async ({
    browser,
    page,
}) => {
    const { manager } = loadContourEnv();
    test.skip(!manager, 'STAGING_TEST_MANAGER_* are not set in the staging env file');
    const candidates = actingCandidates(manager?.username as string);
    expect(
        candidates.length,
        'counterparties of the manager without a portal login',
    ).toBeGreaterThan(0);

    staff = await openManagerPage(browser, await page.evaluate(() => navigator.userAgent));
    await findReadyCounterparty(staff, candidates);
    store = await startActing(staff);
    await addFirstAvailable(store);
    const code = await placeActedOrder(store);
    expect(code).toMatch(/^\d+$/);

    const order = await placedOrder(code);
    const confirmed = await waitForPublished(order.uuid, 'order.confirmed');
    expect(confirmed.filter(r => r.status === 'published')).toHaveLength(1);
    await waitForErpAnswer('order-registration-result', order.uuid);
    const registered = await waitForOrder(code, o => !!o.erpOrderId && o.erpStatus !== 'PENDING');
    expect(registered?.erpOrderId, 'ERP order id set').toBeTruthy();
    expect(readRun().orders.map(o => o.code)).toContain(code);

    await staff.goto(`/orders/${code}`);
    await staff.getByRole('button', { name: 'Show ERP registration details' }).click();
    await expect(staff.getByText('Registration status')).toBeVisible({ timeout: 30_000 });
    await expect(staff.getByText('Not registered')).toHaveCount(0);
});
