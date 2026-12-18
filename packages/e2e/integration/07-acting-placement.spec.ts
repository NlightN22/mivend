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
import { placedOrder, waitForOrder } from './erp-wait';
import { outboxRows } from './order-rows';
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

test('7: a manager places an order for a counterparty without a portal login by acting; the order waits in the confirmation queue', async ({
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
    // A non-prepaid order waits for staff confirmation (docs/order-flow.md): nothing reserved or sent to the ERP yet.
    const held = await waitForOrder(code, o => o.reservationState === 'AWAITING_CONFIRMATION');
    expect(held?.reservationState).toBe('AWAITING_CONFIRMATION');
    expect(outboxRows(order.uuid, 'order.confirmed')).toEqual([]);
    expect(readRun().orders.map(o => o.code)).toContain(code);

    await staff.goto(`/orders/${code}`);
    await expect(staff.getByRole('button', { name: 'Confirm order' })).toBeVisible({
        timeout: 30_000,
    });
});
