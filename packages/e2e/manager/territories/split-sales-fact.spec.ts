import { test, expect } from '@playwright/test';

import { TERRITORY_PARTNERS } from '../../fixtures/seed-partners';
import {
    addMember,
    createChannel,
    createTerritory,
    createTurnoverKpi,
    deactivateChannel,
    deactivateKpi,
    partnerNameOf,
    withdrawPlanDraft,
} from '../../fixtures/territories/setup';
import {
    assignManager,
    createCurrentMonthSalesPlan,
    linkPlanPeople,
    removeSaleLines,
    setAmountsAndReadFact,
    setProductNameRule,
    writeSaleLines,
    type PlanFactRow,
} from '../../fixtures/territories/split-sales';

const RUN = Date.now();
const SPLIT_ERP_ID = TERRITORY_PARTNERS.split.counterparties[0].erpId;
const OIL = { id: 'e2e-prod-001', name: 'Engine Oil 5W-30' };
const FILTER_ID = 'e2e-prod-002';
const PRIMARY_PLAN_MINOR = 200000;
const PRODUCT_PLAN_MINOR = 80000;
// Oil 1000.00 and filter 500.50 now; an older sale outside the period counts nowhere.
const OIL_MINOR = 100000;
const FILTER_MINOR = 50050;

const factsOf = (rows: PlanFactRow[]): Array<number | null> => rows.map(r => r.fact);
// An amount as the portal writes it: any thousands separator, then the two minor digits.
const text = (minor: number): RegExp => {
    const whole = String(Math.floor(minor / 100)).replace(/\B(?=(\d{3})+$)/g, '\u0000');
    const digits = whole.split('\u0000').join('[^\\d]?');
    return new RegExp(`${digits}[.,]${String(minor % 100).padStart(2, '0')}`);
};

test.describe.serial('split territory plan on the sales basis @on:manager-general-director', () => {
    let channelId: string | undefined;
    let kpi: string | undefined;
    const plans: Array<{ planId: string; versionId: string }> = [];
    let partnerName: string;
    let rows: { primary: PlanFactRow[]; product: PlanFactRow[] };

    test.beforeAll(async () => {
        // An ERP user import, two territories and two plan trees take longer than one test's timeout.
        test.setTimeout(180_000);
        await linkPlanPeople();
        const now = new Date().toISOString();
        const line = (productId: string, amount: string, at = now) => ({
            customerId: SPLIT_ERP_ID,
            productId,
            at,
            amount,
            quantity: '1.000',
        });
        writeSaleLines([
            line(OIL.id, '1000.00'),
            line(FILTER_ID, '500.50'),
            line(OIL.id, '9999.00', '2020-01-15T10:00:00Z'),
        ]);
        channelId = await createChannel(`e2e-split-channel-${RUN}`);
        const primary = await createTerritory(`e2e-split-primary-${RUN}`, channelId, 'primary');
        const product = await createTerritory(`e2e-split-product-${RUN}`, channelId, 'product');
        await addMember(primary, SPLIT_ERP_ID);
        partnerName = await partnerNameOf(SPLIT_ERP_ID);
        await addMember(product, SPLIT_ERP_ID);
        await assignManager(primary);
        await assignManager(product);
        await setProductNameRule(product, OIL.name);
        kpi = await createTurnoverKpi(`E2E split sales turnover ${RUN}`);
        for (const [territory, amount] of [
            [primary, PRIMARY_PLAN_MINOR],
            [product, PRODUCT_PLAN_MINOR],
        ] as const) {
            const plan = await createCurrentMonthSalesPlan(territory, kpi);
            plans.push(plan);
            const result = await setAmountsAndReadFact(plan.versionId, kpi, amount);
            if (territory === primary) rows = { ...rows, primary: result };
            else rows = { ...rows, product: result };
        }
    });

    test.afterAll(async () => {
        for (const plan of plans) await withdrawPlanDraft(plan.versionId);
        if (kpi) await deactivateKpi(kpi);
        if (channelId) await deactivateChannel(channelId);
        removeSaleLines();
    });

    test('the primary plan counts the sales outside the product range', () => {
        expect(rows.primary.some(r => r.kind === 'partner')).toBe(true);
        expect(factsOf(rows.primary).every(f => f === FILTER_MINOR)).toBe(true);
        for (const row of rows.primary) {
            expect(row.plan).toBe(PRIMARY_PLAN_MINOR);
            expect(row.gap).toBe(FILTER_MINOR - PRIMARY_PLAN_MINOR);
        }
    });

    test('the product plan counts the sales of its range', () => {
        expect(rows.product.some(r => r.kind === 'partner')).toBe(true);
        expect(factsOf(rows.product).every(f => f === OIL_MINOR)).toBe(true);
        for (const row of rows.product) {
            expect(row.plan).toBe(PRODUCT_PLAN_MINOR);
            expect(row.gap).toBe(OIL_MINOR - PRODUCT_PLAN_MINOR);
        }
    });

    test('the partners tab shows plan, fact and the gap of the split plan', async ({ page }) => {
        await page.goto(`/sales-plans/${plans[0].planId}?tab=partners`);
        const row = page
            .getByRole('main')
            .getByRole('row')
            .filter({ hasText: partnerName })
            .filter({ hasText: text(FILTER_MINOR) });
        await expect(row).toBeVisible();
        await expect(row).toContainText(text(PRIMARY_PLAN_MINOR));
        await expect(row).toContainText(text(PRIMARY_PLAN_MINOR - FILTER_MINOR));
    });
});
