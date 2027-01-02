import { test, expect } from '@playwright/test';

import { TERRITORY_PARTNERS } from '../../fixtures/seed-partners';
import {
    addMember,
    createChannel,
    createTerritory,
    deactivateChannel,
} from '../../fixtures/territories/setup';

const RUN = Date.now();
const MEMBER_ERP_ID = TERRITORY_PARTNERS.members.counterparties[0].erpId;

test.describe.serial('territory members are partners @on:manager-general-director', () => {
    let channelId: string | undefined;
    let territoryId: string;
    let counterpartyName: string;

    test.beforeAll(async () => {
        channelId = await createChannel(`e2e-members-channel-${RUN}`);
        territoryId = await createTerritory(`e2e-members-territory-${RUN}`, channelId, 'primary');
        counterpartyName = await addMember(territoryId, MEMBER_ERP_ID);
    });

    test.afterAll(async () => {
        if (channelId) await deactivateChannel(channelId);
    });

    test('the members tab lists the partner with the number of counterparties behind it', async ({
        page,
    }) => {
        await page.goto(`/territories/${territoryId}`);
        const main = page.getByRole('main');
        await expect(main.getByRole('columnheader', { name: 'Partner' })).toBeVisible();
        await expect(main.getByRole('columnheader', { name: 'Counterparties' })).toBeVisible();
        await expect(main.getByRole('row')).toHaveCount(2);
    });

    test('the counterparties behind the partner open in a dialog and are searchable', async ({
        page,
    }) => {
        await page.goto(`/territories/${territoryId}`);
        const main = page.getByRole('main');
        await main.getByRole('row').nth(1).getByRole('button', { name: /^\d+$/ }).click();
        await expect(page.getByRole('dialog').getByText(counterpartyName)).toBeVisible();
        await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click();

        await main.getByPlaceholder(/Partner name or number/).fill(counterpartyName);
        await expect(main.getByRole('row')).toHaveCount(2);
        await main.getByPlaceholder(/Partner name or number/).fill('no-such-partner-or-code');
        await expect(main.getByText('No partners')).toBeVisible();
    });

    test('the add dialog adds partners and explains why a counterparty without a partner is absent', async ({
        page,
    }) => {
        await page.goto(`/territories/${territoryId}`);
        await page.getByRole('button', { name: 'Add partners' }).click();
        const dialog = page.getByRole('dialog');
        await expect(
            dialog.getByText(/A counterparty without a partner cannot be added/),
        ).toBeVisible();
        await expect(dialog.getByRole('link', { name: 'Open the partners' })).toBeVisible();
    });
});
