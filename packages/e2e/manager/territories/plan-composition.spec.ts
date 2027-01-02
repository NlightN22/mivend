import { test, expect } from '@playwright/test';

import { E2E_OTHER_COUNTERPARTY_ID } from '../../fixtures/seed';
import { TERRITORY_PARTNERS } from '../../fixtures/seed-partners';
import {
    addMember,
    createChannel,
    createNextMonthPlan,
    createTerritory,
    createTurnoverKpi,
    deactivateChannel,
    deactivateKpi,
    partnerNameOf,
    withdrawPlanDraft,
} from '../../fixtures/territories/setup';

const RUN = Date.now();
const FROZEN_ERP_ID = TERRITORY_PARTNERS.composition.counterparties[0].erpId;

test.describe.serial('frozen composition of a territory plan @on:manager-general-director', () => {
    let channelId: string | undefined;
    let kpi: string | undefined;
    let plan: { planId: string; versionId: string } | undefined;
    let frozen: string;
    let joinedLater: string;

    test.beforeAll(async () => {
        channelId = await createChannel(`e2e-plan-channel-${RUN}`);
        const territoryId = await createTerritory(
            `e2e-plan-territory-${RUN}`,
            channelId,
            'primary',
        );
        await addMember(territoryId, FROZEN_ERP_ID);
        frozen = await partnerNameOf(FROZEN_ERP_ID);
        kpi = await createTurnoverKpi(`E2E composition turnover ${RUN}`);
        plan = await createNextMonthPlan(territoryId, kpi);
        await addMember(territoryId, E2E_OTHER_COUNTERPARTY_ID);
        joinedLater = await partnerNameOf(E2E_OTHER_COUNTERPARTY_ID);
    });

    test.afterAll(async () => {
        if (plan) await withdrawPlanDraft(plan.versionId);
        if (kpi) await deactivateKpi(kpi);
        if (channelId) await deactivateChannel(channelId);
    });

    test('the partners tab keeps the members of the composition day', async ({ page }) => {
        await page.goto(`/sales-plans/${plan?.planId}?tab=partners`);
        const main = page.getByRole('main');
        const row = main.getByRole('row').filter({ hasText: frozen });
        await expect(row.getByText('Territory member')).toBeVisible();
        await expect(main.getByText(joinedLater, { exact: true })).toHaveCount(0);
    });

    test('the products tab of a primary plan lists only what product territories took', async ({
        page,
    }) => {
        // The first visit compiles the tab in the dev server.
        test.slow();
        await page.goto(`/sales-plans/${plan?.planId}?tab=products`);
        const main = page.getByRole('main');
        await expect(main.getByText('Pairs carved out to product territories.')).toBeVisible({
            timeout: 60_000,
        });
        await expect(
            main.getByText('No products are frozen with a product territory.'),
        ).toBeVisible();
    });
});
