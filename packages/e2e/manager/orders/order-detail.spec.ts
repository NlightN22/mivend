import { test, expect, type Page } from '@playwright/test';
import { readE2eOrder } from '../../helpers/e2e-order';
import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import {
    cancelTestOrder,
    createConfirmedOrder,
    releaseOrderReservation,
} from '../../helpers/manager-order';
import { MANAGER_ACCOUNTS } from '../../fixtures/accounts';

test('order detail shows the header fields, the customer summary, the lines table and the history below @read-only', async ({
    page,
}) => {
    const order = readE2eOrder();

    await page.goto(`/orders/${order.code}`);
    await expect(page.getByRole('heading', { name: 'Order lines' })).toBeVisible({
        timeout: 15000,
    });
    const fields = page.locator('.order-fields');
    for (const label of ['Contract', 'Delivery', 'Price type', 'ERP registration']) {
        await expect(fields).toContainText(label);
    }
    const summary = page.getByTestId('order-customer-summary');
    await expect(summary).toContainText('Sales last 30 days');
    await expect(summary).toContainText('Outstanding balance');
    await expect(page.locator('.mv-doc-lines__table thead')).toContainText('Available');
    await expect(page.locator('.mv-doc-lines__table thead')).toContainText('Discount');
    await expect(page.locator('.mv-doc-lines__table thead')).toContainText('Reserve');
    await expect(page.getByTestId('doc-total-positions')).toContainText('Positions');
    await expect(page.getByText('E2E Co').first()).toBeVisible();

    for (const removed of ['Order context', 'Order controls', 'Approvals for this order']) {
        await expect(page.getByRole('heading', { name: removed })).toHaveCount(0);
    }
});

test("the action menu opens this order's proforma invoices and documents @read-only", async ({
    page,
}) => {
    await page.goto(`/orders/${readE2eOrder().code}`);
    await expect(page.getByRole('heading', { name: 'Order lines' })).toBeVisible({
        timeout: 15000,
    });

    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Proforma invoices' }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toContainText('Proforma invoices');
    await expect(modal.getByRole('link', { name: 'Open in the list' })).toHaveAttribute(
        'href',
        /\/proforma-invoices\?search=/,
    );
    await modal.getByRole('button', { name: 'Close' }).click();

    await page.getByRole('button', { name: 'More actions' }).click();
    await page.getByRole('menuitem', { name: 'Documents' }).click();
    await expect(page.getByRole('dialog')).toContainText('Documents');
});

test('the customer summary shows the credit figures to every role that sees the order @read-only', async ({
    page,
}) => {
    await page.goto(`/orders/${readE2eOrder().code}`);
    const summary = page.getByTestId('order-customer-summary');
    await expect(summary).toContainText('Credit limit', { timeout: 15000 });
    await expect(summary).toContainText('Available credit');
});

test.describe('a flagged cell of the shared e2e order @on:manager-general-director', () => {
    // A line that asks for more than the stock has is flagged in its Available cell.
    const SKU = 'E2E-FLT-001';
    let token: string;

    async function removeFlaggedLine(): Promise<void> {
        const order = readE2eOrder();
        const found = await adminGql<{
            order: { lines: { id: string; productVariant: { sku: string } }[] };
        }>(
            `query($id: ID!) { order(id: $id) { lines { id productVariant { sku } } } }`,
            { id: order.id },
            token,
        );
        const extra = found.data.order.lines.find(l => l.productVariant.sku === SKU);
        if (!extra) return;
        await adminGql(
            `mutation($o: ID!, $l: ID!) { removeOrderLine(orderId: $o, orderLineId: $l) }`,
            { o: order.id, l: extra.id },
            token,
        );
    }

    test.beforeEach(async () => {
        token = await adminTokenFor(
            MANAGER_ACCOUNTS.generalDirector.username,
            MANAGER_ACCOUNTS.generalDirector.password,
        );
        await releaseOrderReservation(token, readE2eOrder().id);
        await removeFlaggedLine();
        await adminGql(
            `mutation($o: ID!, $s: String!, $q: Int!) { addOrderLineBySku(orderId: $o, sku: $s, quantity: $q) }`,
            { o: readE2eOrder().id, s: SKU, q: 5000 },
            token,
        );
    });

    test.afterEach(async () => {
        await removeFlaggedLine();
    });

    test('shows only an icon and opens a popover with what is wrong there', async ({ page }) => {
        await page.goto(`/orders/${readE2eOrder().code}`);
        await expect(page.getByRole('heading', { name: 'Order lines' })).toBeVisible({
            timeout: 15000,
        });

        const flag = page.getByRole('button', { name: 'Show what is wrong here' }).first();
        await expect(flag).toBeVisible();
        await flag.click();
        // The hover tooltip stays in the DOM hidden next to the opened popover, so scope to the visible popover.
        await expect(page.locator('.mv-popover__popper:visible .flag-notes')).toContainText(
            'The warehouses cannot cover the ordered quantity',
        );

        for (const duplicated of ['Reservation failed', 'Cut for lack of stock', 'ERP document']) {
            await expect(page.getByRole('heading', { name: duplicated })).toHaveCount(0);
        }
        await expect(
            page.getByRole('button', { name: 'Cut lines to available stock' }),
        ).toHaveCount(0);
    });
});

test.describe('reservation term of an own e2e order', () => {
    // A filed term request cannot be withdrawn, so every run places its own order and cancels it.
    let token: string;
    let order: { id: string; code: string };

    test.beforeEach(async () => {
        // Placing an own order through the acting checkout takes most of the default timeout.
        test.setTimeout(90_000);
        token = await adminTokenFor(
            MANAGER_ACCOUNTS.operator.username,
            MANAGER_ACCOUNTS.operator.password,
        );
        const shared = await adminGql<{
            order: { customer: { id: string }; lines: { productVariant: { id: string } }[] };
        }>(
            `query($id: ID!) { order(id: $id) { customer { id } lines { productVariant { id } } } }`,
            { id: readE2eOrder().id },
            token,
        );
        order = await createConfirmedOrder(
            token,
            shared.data.order.customer.id,
            shared.data.order.lines[0]!.productVariant.id,
        );
        await releaseOrderReservation(token, order.id);
    });

    test.afterEach(async () => {
        await cancelTestOrder(token, order.id);
    });

    // Only the operator is linked to an ERP user in the seed, which filing a term needs.
    test('confirming an order sends the typed term for approval and reserves nothing yet @smoke @on:manager-operator', async ({
        page,
    }) => {
        await page.goto(`/orders/${order.code}`);
        const reserve = page.locator('.doc-row td[data-label="Reserve"]').first();
        await expect(reserve).toContainText(/^\s*0 \/ \d+/, { timeout: 15000 });
        await page.getByRole('button', { name: 'Confirm order' }).click();
        await page.getByRole('button', { name: 'Confirm', exact: true }).click();

        const term = page.getByTestId('reservation-term');
        await expect(term).toContainText('Waiting for approval');
        await expect(term).toContainText('Confirmation: reservation for 3 days');
        await expect(reserve).toContainText(/^\s*0 \/ \d+/);
        await expect(page.getByRole('button', { name: 'Confirm order' })).toBeDisabled();
        await expect(page.getByTestId('confirm-blocked')).toContainText(
            'a reservation term request is already waiting for a decision',
        );
    });
});

test.describe('adding and deleting positions of the shared e2e order @on:manager-operator @on:manager-manager', () => {
    const SKU = 'E2E-OIL-002';
    let token: string;

    async function removeAddedLine(): Promise<void> {
        const order = readE2eOrder();
        const found = await adminGql<{
            order: { lines: { id: string; productVariant: { sku: string } }[] };
        }>(
            `query($id: ID!) { order(id: $id) { lines { id productVariant { sku } } } }`,
            { id: order.id },
            token,
        );
        const extra = found.data.order.lines.find(l => l.productVariant.sku === SKU);
        if (!extra) return;
        await adminGql(
            `mutation($o: ID!, $l: ID!) { removeOrderLine(orderId: $o, orderLineId: $l) }`,
            { o: order.id, l: extra.id },
            token,
        );
    }

    test.beforeEach(async () => {
        token = await adminTokenFor(
            MANAGER_ACCOUNTS.operator.username,
            MANAGER_ACCOUNTS.operator.password,
        );
        await releaseOrderReservation(token, readE2eOrder().id);
        await removeAddedLine();
    });

    test.afterEach(async () => {
        await removeAddedLine();
    });

    async function addBySearch(page: Page, term: string): Promise<void> {
        await page.getByRole('button', { name: 'Add position' }).click({ timeout: 15000 });
        await page.getByLabel('Article or product name').fill(term);
        await page.getByRole('button', { name: new RegExp(SKU) }).click();
        await expect(page.getByLabel('Unit price', { exact: true })).toHaveCount(0);
        await expect(page.getByTestId('add-row-available')).not.toHaveText('—');
        await expect(page.getByLabel('Price', { exact: true })).not.toHaveValue('');
        await page.getByRole('button', { name: 'Add position', exact: true }).click();
        // The row appears on success; a refusal stays inline in the add row, so fail with its text.
        await page
            .locator(`[data-testid="order-line-${SKU}"], [data-testid="add-row-error"]`)
            .first()
            .waitFor({ timeout: 15000 });
        expect(await page.getByTestId('add-row-error').allInnerTexts()).toEqual([]);
    }

    test('a position is added by its article and deleted with the row trash button', async ({
        page,
    }) => {
        await page.goto(`/orders/${readE2eOrder().code}`);
        await addBySearch(page, SKU);

        const row = page.getByTestId(`order-line-${SKU}`);
        await expect(row).toBeVisible({ timeout: 15000 });

        await row.getByRole('button', { name: 'Delete position' }).click();
        await page
            .getByRole('dialog')
            .getByRole('button', { name: /^Delete 1 position/ })
            .click();
        await expect(row).toHaveCount(0);
    });

    test('the add row quantity is typeable and reverts an invalid entry on blur', async ({
        page,
    }) => {
        await page.goto(`/orders/${readE2eOrder().code}`);
        await page.getByRole('button', { name: 'Add position' }).click({ timeout: 15000 });
        const quantity = page.getByTestId('order-add-row').getByLabel('Quantity');
        await quantity.fill('abc');
        await expect(quantity).toHaveAttribute('aria-invalid', 'true');
        await quantity.blur();
        await expect(quantity).toHaveValue('1');
        await quantity.fill('3');
        await expect(quantity).toHaveValue('3');
        await page.getByRole('button', { name: 'Cancel adding' }).click();
    });

    test('selected positions are deleted in bulk with a confirmation', async ({ page }) => {
        await page.goto(`/orders/${readE2eOrder().code}`);
        await addBySearch(page, SKU);
        const row = page.getByTestId(`order-line-${SKU}`);
        await expect(row).toBeVisible();

        await row.getByRole('checkbox').check();
        await expect(page.getByTestId('doc-selected-count')).toHaveText('Selected: 1');
        await page.getByTestId('doc-selection-bar').getByRole('button', { name: 'Delete' }).click();
        await page
            .getByRole('dialog')
            .getByRole('button', { name: /^Delete 1 position/ })
            .click();
        await expect(row).toHaveCount(0);
    });
});

test('a department head sees the order actions inactive, with who can do them @on:manager-department-head', async ({
    page,
}) => {
    // A reserved order offers no confirmation to anyone.
    const operator = await adminTokenFor(
        MANAGER_ACCOUNTS.operator.username,
        MANAGER_ACCOUNTS.operator.password,
    );
    await releaseOrderReservation(operator, readE2eOrder().id);
    await page.goto(`/orders/${readE2eOrder().code}`);

    await expect(page.getByRole('button', { name: 'Confirm order' })).toBeDisabled({
        timeout: 15000,
    });
    await expect(page.getByText('Orders are confirmed by a manager or operator.')).toBeVisible();
    const note = page.getByTestId('order-rights-note');
    await expect(note.getByRole('button', { name: 'Add position' })).toBeDisabled();
    await expect(note).toContainText(
        'Order lines are changed by a manager with the right to change orders.',
    );
    await expect(note).toContainText('Prices are changed by a manager or operator.');
});
