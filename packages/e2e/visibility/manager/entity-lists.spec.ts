import { expect, test } from '@playwright/test';
import type { VisOrder } from '../../fixtures/visibility/ids';
import {
    clientName,
    CUSTOMERS,
    type ActorKey,
    type CustomerKey,
} from '../../fixtures/visibility/plan';
import { formatDocumentNumber } from '../../helpers/e2e-order';
import { expectNotReceived, openManagerAs, shot, visData } from '../session';

let orders: Record<CustomerKey, VisOrder>;

test.beforeAll(async () => {
    ({ orders } = await visData());
});

const clientOf = (key: CustomerKey): string =>
    clientName(CUSTOMERS.find(c => c.key === key)!.client);

// A head also sees the documents of its reporting team (customer-b is served by manager-b, a subordinate).
const CASES: { actor: ActorKey; own: CustomerKey; other?: CustomerKey; team?: CustomerKey }[] = [
    { actor: 'head-a', own: 'customer-a', other: 'customer-a-point', team: 'customer-b' },
    { actor: 'manager-b', own: 'customer-b', other: 'customer-a' },
];

for (const { actor, own, other, team } of CASES) {
    test.describe(`${actor} sees its own and its team's documents, not the other branch's`, () => {
        test('orders list', async ({ browser }) => {
            const s = await openManagerAs(browser, actor);
            try {
                await s.page.goto('/orders');
                await expect(s.page.getByText(orders[own].displayCode).first()).toBeVisible({
                    timeout: 15000,
                });
                if (team)
                    await expect(s.page.getByText(orders[team].displayCode).first()).toBeVisible();
                if (other)
                    await expectNotReceived(s, [orders[other].displayCode, orders[other].code]);
                await shot(s.page, `orders-${actor}`);
            } finally {
                await s.context.close();
            }
        });

        test('proforma invoices list', async ({ browser }) => {
            test.setTimeout(60000);
            const s = await openManagerAs(browser, actor);
            try {
                const ownNumber = orders[own].proforma.number;
                await s.page.goto(`/proforma-invoices?search=${ownNumber}`);
                await expect(s.page.getByText(formatDocumentNumber(ownNumber)).first()).toBeVisible(
                    {
                        timeout: 15000,
                    },
                );
                if (team) {
                    const teamNumber = orders[team].proforma.number;
                    await s.page.goto(`/proforma-invoices?search=${teamNumber}`);
                    await expect(
                        s.page.getByText(formatDocumentNumber(teamNumber)).first(),
                    ).toBeVisible({ timeout: 15000 });
                }
                if (other)
                    await expectNotReceived(s, [orders[other].proforma.number, clientOf(other)]);
                await shot(s.page, `proformas-${actor}`);
            } finally {
                await s.context.close();
            }
        });

        test('payments list', async ({ browser }) => {
            const s = await openManagerAs(browser, actor);
            try {
                await s.page.goto('/payments');
                const row = s.page.locator('main').getByText(clientOf(own), { exact: true });
                await expect(row.first()).toBeVisible({ timeout: 15000 });
                if (team)
                    await expect(
                        s.page.locator('main').getByText(clientOf(team), { exact: true }).first(),
                    ).toBeVisible();
                if (other) await expectNotReceived(s, [clientOf(other)]);
                await shot(s.page, `payments-${actor}`);
            } finally {
                await s.context.close();
            }
        });
    });
}
