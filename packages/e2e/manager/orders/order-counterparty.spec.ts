import { TEST_TIMEOUT_MS } from '../../timeouts';
import { test, expect } from '@playwright/test';
import { adminGql, shopGql, shopLoginCookie } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { postWithPortalPartners, type ImportRecord } from '../../helpers/portal-partners';
import { formatDocumentNumber } from '../../helpers/e2e-order';
import { cancelTestOrder, createConfirmedOrder } from '../../helpers/manager-order';
import { MANAGER_ACCOUNTS, SUPERADMIN } from '../../fixtures/accounts';
import { E2E_CUSTOMER } from '../../fixtures/seed';
import { SEED_LOCATION } from '../../fixtures/seed-location';

const RUN = Date.now();
const ORDER_CP = {
    counterpartyErpId: `e2e-cnt-ordercp-${RUN}`,
    pointErpId: `e2e-tp-ordercp-${RUN}`,
    shortName: 'Ordercp Own Co',
    customerEmail: `e2e-ordercp-${RUN}@test.example`,
    password: 'E2eTest123!',
};

function counterpartyRecord(isActive: boolean): { type: 'counterparty'; data: object } {
    return {
        type: 'counterparty',
        data: {
            erpId: ORDER_CP.counterpartyErpId,
            legalName: 'Ordercp Own Company',
            shortName: ORDER_CP.shortName,
            inn: '5100000004',
            creditLimit: 1000000,
            creditBalance: 0,
            paymentDelayDays: 30,
            priceType: 'WHOLESALE',
            isActive,
            departmentId: 'dept-sales',
        },
    };
}

function pointRecord(isActive: boolean): { type: 'tradingPoint'; data: object } {
    return {
        type: 'tradingPoint',
        data: {
            erpId: ORDER_CP.pointErpId,
            counterpartyErpId: ORDER_CP.counterpartyErpId,
            name: 'Ordercp Own Point',
            address: 'Order Own Street 1',
            ...SEED_LOCATION,
            isActive,
        },
    };
}

async function importRecords(tag: string, records: unknown[]): Promise<void> {
    const exchangeId = `e2e-ordercp-${tag}-${RUN}`;
    await postWithPortalPartners(exchangeId, records as ImportRecord[]);
}

// the ERP streams never write servicingBranchId, which order stock allocation keys on.
async function prepareCustomer(
    adminToken: string,
    counterpartyId: string,
): Promise<{ pointId: string }> {
    const branches = await adminGql<{ branches: { id: string; erpId: string; name: string }[] }>(
        `query { branches { id erpId name } }`,
        undefined,
        adminToken,
    );
    const branchId = branches.data.branches.find(b => b.name === 'Central branch')?.id;
    const points = await adminGql<{
        counterparty: { tradingPoints: { id: string; erpId: string }[] };
    }>(
        `query($id: ID!) { counterparty(id: $id) { tradingPoints { id erpId } } }`,
        { id: counterpartyId },
        adminToken,
    );
    const pointId = points.data.counterparty.tradingPoints.find(
        tp => tp.erpId === ORDER_CP.pointErpId,
    )?.id;
    if (!branchId || !pointId) throw new Error('Runtime order counterparty point is not ready');
    await adminGql(
        `mutation($id: ID!, $input: TradingPointDetailsInput!) {
            updateTradingPointDetails(id: $id, input: $input) { id }
        }`,
        { id: pointId, input: { servicingBranchId: branchId, ...SEED_LOCATION } },
        adminToken,
    );
    const cookie = await shopLoginCookie(ORDER_CP.customerEmail, ORDER_CP.password);
    const preferred = await shopGql<{ setPreferredTradingPoint: boolean }>(
        `mutation($id: ID!) { setPreferredTradingPoint(tradingPointId: $id) }`,
        { id: pointId },
        cookie,
    );
    if (!preferred.setPreferredTradingPoint) throw new Error('setPreferredTradingPoint failed');
    return { pointId };
}

interface Placed {
    code: string;
    counterpartyId: string;
    priceType: string;
}

interface Fallback {
    code: string;
}

async function customerIdByEmail(token: string, email: string): Promise<string> {
    const found = await adminGql<{ customers: { items: { id: string }[] } }>(
        `query($e: String!) { customers(options: { filter: { emailAddress: { eq: $e } } }) { items { id } } }`,
        { e: email },
        token,
    );
    const id = found.data.customers.items[0]?.id;
    if (!id) throw new Error(`Customer ${email} not found; the e2e seed must provide it`);
    return id;
}

test.describe('order counterparty comes from the order itself @on:manager-operator', () => {
    let operatorToken: string;
    let superadminToken: string;
    let directorToken: string;
    let own: Placed;
    let fallback: Fallback;
    const created: string[] = [];
    const drafts: string[] = [];

    test.beforeAll(async () => {
        test.setTimeout(TEST_TIMEOUT_MS.slow);
        operatorToken = await adminTokenFor(
            MANAGER_ACCOUNTS.operator.username,
            MANAGER_ACCOUNTS.operator.password,
        );
        directorToken = await adminTokenFor(
            MANAGER_ACCOUNTS.generalDirector.username,
            MANAGER_ACCOUNTS.generalDirector.password,
        );
        superadminToken = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
        await importRecords('create', [
            counterpartyRecord(true),
            {
                type: 'contract',
                data: {
                    erpId: `e2e-contract-ordercp-${RUN}`,
                    counterpartyErpId: ORDER_CP.counterpartyErpId,
                    name: 'E2E order counterparty contract',
                    organizationId: 'e2e-org-001',
                    priceTypeId: 'WHOLESALE',
                    creditLimit: '100000',
                    debtDaysLimit: 14,
                    isActive: true,
                },
            },
            {
                type: 'customer',
                data: {
                    email: ORDER_CP.customerEmail,
                    firstName: 'E2E',
                    lastName: 'OrderOwn',
                    password: ORDER_CP.password,
                },
            },
            {
                type: 'customerCounterparty',
                data: {
                    customerEmail: ORDER_CP.customerEmail,
                    counterpartyErpId: ORDER_CP.counterpartyErpId,
                },
            },
            pointRecord(true),
        ]);
        const variants = await adminGql<{ productVariants: { items: { id: string }[] } }>(
            `query { productVariants(options: { filter: { sku: { eq: "E2E-OIL-001" } } }) { items { id } } }`,
            undefined,
            operatorToken,
        );
        const variantId = variants.data.productVariants.items[0]?.id;
        const counterparties = await adminGql<{
            counterparties: { items: { id: string; erpId: string; priceType: string }[] };
        }>(
            `query($s: String) { counterparties(options: { search: $s, take: 20 }) { items { id erpId priceType } } }`,
            { s: ORDER_CP.shortName },
            directorToken,
        );
        const counterparty = counterparties.data.counterparties.items.find(
            c => c.erpId === ORDER_CP.counterpartyErpId,
        );
        const team = await adminGql<{
            teamMembers: { id: string; firstName: string; lastName: string }[];
        }>(`query { teamMembers { id firstName lastName } }`, undefined, operatorToken);
        const managerId = team.data.teamMembers.find(
            m => m.firstName === 'Petr' && m.lastName === 'Manager',
        )?.id;
        if (!variantId || !counterparty || !managerId) {
            throw new Error(
                'E2E seed data is missing; seed-erp.mjs or global-setup must provide it',
            );
        }
        await prepareCustomer(directorToken, counterparty.id);
        await adminGql(
            `mutation($c: ID!, $a: ID!) { reassignCounterpartyManager(counterpartyId: $c, administratorId: $a) { id } }`,
            { c: counterparty.id, a: managerId },
            directorToken,
        );

        const customerId = await customerIdByEmail(operatorToken, ORDER_CP.customerEmail);
        const order = await createConfirmedOrder(operatorToken, customerId, variantId);
        created.push(order.id);
        // Soft-deleting the portal customer leaves the counterparty on the order only.
        await adminGql(
            `mutation($id: ID!) { deactivateCounterpartyPortalAccess(customerId: $id) { id } }`,
            { id: customerId },
            directorToken,
        );
        const check = await adminGql<{ order: { counterparty: { id: string } | null } }>(
            `query($id: ID!) { order(id: $id) { counterparty { id } } }`,
            { id: order.id },
            operatorToken,
        );
        expect(check.data.order.counterparty?.id).toBe(counterparty.id);
        own = {
            code: order.code,
            counterpartyId: counterparty.id,
            priceType: counterparty.priceType,
        };

        // A draft carries no counterparty of its own, so the card falls back to the customer's.
        const draft = await adminGql<{ createDraftOrder: { id: string; code: string } }>(
            `mutation { createDraftOrder { id code } }`,
            undefined,
            operatorToken,
        );
        drafts.push(draft.data.createDraftOrder.id);
        await adminGql(
            `mutation($o: ID!, $c: ID!) { setCustomerForDraftOrder(orderId: $o, customerId: $c) { __typename } }`,
            {
                o: draft.data.createDraftOrder.id,
                c: await customerIdByEmail(operatorToken, E2E_CUSTOMER.email),
            },
            superadminToken,
        );
        fallback = { code: draft.data.createDraftOrder.code };
    });

    test.afterAll(async () => {
        test.setTimeout(TEST_TIMEOUT_MS.slow);
        for (const id of created) await cancelTestOrder(operatorToken, id);
        for (const id of drafts) {
            await adminGql(
                `mutation($id: ID!) { deleteDraftOrder(orderId: $id) { result } }`,
                { id },
                superadminToken,
            );
        }
        await importRecords('retire', [pointRecord(false), counterpartyRecord(false)]);
    });

    test('the list row shows the counterparty short name and its manager @read-only', async ({
        page,
    }) => {
        await page.goto('/orders');
        await page.getByPlaceholder('Search orders…').fill(own.code);
        await expect(page.getByRole('row')).toHaveCount(2, { timeout: 15000 });
        const row = page.getByRole('row').filter({ hasText: formatDocumentNumber(own.code) });
        await expect(row).toContainText(ORDER_CP.shortName);
        await expect(row).toContainText('Petr Manager');
    });

    test('the card header links the counterparty and shows its price type @read-only', async ({
        page,
    }) => {
        await page.goto(`/orders/${own.code}`);
        const link = page.locator('.order-header__link[href^="/customers/"]');
        await expect(link).toHaveText(ORDER_CP.shortName, { timeout: 15000 });
        await expect(link).toHaveAttribute('href', `/customers/${own.counterpartyId}`);
        await expect(page.getByTestId('order-price-type')).toHaveText(own.priceType);
    });

    test('an order with the counterparty only through its customer still shows it @read-only', async ({
        page,
    }) => {
        await page.goto(`/orders/${fallback.code}`);
        await expect(page.locator('.order-header__link[href^="/customers/"]')).toHaveText(
            'E2E Co',
            {
                timeout: 15000,
            },
        );
    });
});
