import { test, expect } from '@playwright/test';

import { E2E_COUNTERPARTY_ID } from '../../fixtures/seed';
import {
    addMember,
    createChannel,
    createRangeProduct,
    createTerritory,
    deactivateChannel,
    deleteRangeProduct,
    recheckProductCoverage,
} from '../../fixtures/territories/setup';

const RUN = Date.now();
const TOKEN = `E2E Range ${RUN}`;
const FIRST = `${TOKEN} first`;
const GAINED = `${TOKEN} gained`;
const SOURCE = `e2e-range-source-${RUN}`;
const TARGET = `e2e-range-target-${RUN}`;

test.describe.serial('product territory range @on:manager-general-director', () => {
    let channelId: string | undefined;
    let sourceId: string;
    let targetId: string;
    let customer: string;
    const products: string[] = [];

    test.beforeAll(async () => {
        channelId = await createChannel(`e2e-range-channel-${RUN}`);
        sourceId = await createTerritory(SOURCE, channelId, 'product');
        targetId = await createTerritory(TARGET, channelId, 'product');
        customer = await addMember(sourceId, E2E_COUNTERPARTY_ID);
        products.push(await createRangeProduct(FIRST));
    });

    test.afterAll(async () => {
        for (const id of products) await deleteRangeProduct(id);
        if (channelId) await deactivateChannel(channelId);
    });

    test('a rule is saved from the next plan period, with no date to pick', async ({ page }) => {
        await page.goto(`/territories/${sourceId}?tab=range`);
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Edit range' }).click();
        await expect(main.getByText('the start of the next plan period')).toBeVisible();
        await main.getByRole('button', { name: 'Add an including rule' }).click();
        await main.getByRole('button', { name: 'Add condition' }).click();
        await page.getByRole('menuitem', { name: 'Part of the name' }).click();
        await main.locator('.rule-condition').getByRole('textbox').fill(TOKEN);
        const save = main.getByRole('button', { name: 'Save range' });
        await expect(save).toBeEnabled();
        await save.click();
        await expect(main.getByRole('button', { name: 'Edit range' })).toBeVisible();
        await expect(main.getByText(TOKEN)).toBeVisible();
    });

    test('the transfer preview shows what moves, from when and who falls back', async ({
        page,
    }) => {
        await page.goto(`/territories/${sourceId}?tab=range`);
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Transfer part of the range' }).click();
        await main.getByRole('combobox').first().selectOption(targetId);
        await main.getByRole('button', { name: 'Add a condition set' }).click();
        await main.getByRole('button', { name: 'Add condition' }).click();
        await page.getByRole('menuitem', { name: 'Part of the name' }).click();
        await main.locator('.rule-condition').getByRole('textbox').fill(TOKEN);
        const preview = main.locator('.transfer-preview');
        await expect(preview.getByText('the start of the next plan period')).toBeVisible();
        await expect(preview.getByText(FIRST)).toBeVisible();
        await expect(preview.getByRole('link', { name: customer })).toBeVisible();
        await expect(preview.getByText('no primary territory')).toBeVisible();
        await main.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(main.getByRole('button', { name: 'Edit range' })).toBeVisible();
    });

    test('a product the range gained is reviewed and applied from product coverage', async ({
        page,
    }) => {
        products.push(await createRangeProduct(GAINED));
        await recheckProductCoverage(sourceId);
        await page.goto('/territory-product-coverage');
        const row = page.getByRole('main').getByRole('row').filter({ hasText: SOURCE });
        await row.getByRole('button', { name: 'New products' }).click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByText(GAINED)).toBeVisible();
        await expect(dialog.getByText(FIRST)).toHaveCount(0);
        await dialog.getByRole('button', { name: 'Apply from the next boundary' }).click();
        await expect(dialog).toBeHidden();
        await expect(row.getByRole('button', { name: 'New products' })).toHaveCount(0);
    });
});
