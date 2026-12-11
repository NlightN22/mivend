import { test, expect, type Page } from '@playwright/test';

import { LIMIT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';
import { findSeededContract } from '../../helpers/contracts';

const JUSTIFICATION =
    'The client opened a second shop and orders more every month, paying on time.';

let contractId = '';

test.beforeAll(async () => {
    contractId = (await findSeededContract(LIMIT_CONTRACT_ERP_ID)).id;
});

async function openLimitForm(page: Page): Promise<ReturnType<Page['getByRole']>> {
    await page.goto(`/contracts/${contractId}`);
    await page.getByTestId('contract-limit').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    return dialog;
}

test('the limit change form validates figures and the justification @on:manager-general-director @read-only', async ({
    page,
}) => {
    const dialog = await openLimitForm(page);
    const send = dialog.getByTestId('limit-send');
    await expect(dialog.getByText('Enter a new limit or term to continue.')).toBeVisible();
    await expect(send).toBeDisabled();

    await dialog.getByTestId(`limit-amount-${contractId}`).fill('12.345');
    await expect(
        dialog.getByText('Enter an amount in whole units, up to 2 decimals'),
    ).toBeVisible();
    await dialog.getByTestId(`limit-days-${contractId}`).fill('abc');
    await expect(dialog.getByText('Enter whole days from 0 to 36500')).toBeVisible();

    await dialog.getByTestId(`limit-amount-${contractId}`).fill('150000');
    await dialog.getByTestId(`limit-days-${contractId}`).fill('14');
    await expect(dialog.getByTestId('limit-total')).toBeVisible({ timeout: 15000 });
    await expect(send).toBeDisabled();

    await dialog.getByTestId('limit-justification').fill('Too short');
    await expect(send).toBeDisabled();
    await dialog.getByTestId('limit-justification').fill(JUSTIFICATION);
    await expect(send).toBeEnabled();

    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toHaveCount(0);
});

test('a filed limit change request is listed on the card as on approval and blocks a second one @on:manager-general-director', async ({
    page,
}) => {
    const dialog = await openLimitForm(page);
    await dialog.getByTestId(`limit-amount-${contractId}`).fill('120000');
    await expect(dialog.getByTestId('limit-total')).toBeVisible({ timeout: 15000 });
    await dialog.getByTestId('limit-justification').fill(JUSTIFICATION);
    await dialog.getByTestId('limit-send').click();

    await expect(dialog).toHaveCount(0, { timeout: 15000 });
    await expect(page.getByText(/Request \d+ is sent for approval/)).toBeVisible();
    const panel = page.locator('[data-testid^="limit-request-"]').first();
    await expect(panel).toBeVisible({ timeout: 15000 });
    await expect(panel.getByText('On approval')).toBeVisible();
    await expect(panel.getByText(/100[\s,]?000/).first()).toBeVisible();

    await page.getByTestId('contract-limit').click();
    const again = page.getByRole('dialog');
    await again.getByTestId(`limit-amount-${contractId}`).fill('130000');
    await expect(again.getByTestId('limit-total')).toBeVisible({ timeout: 15000 });
    await again.getByTestId('limit-justification').fill(JUSTIFICATION);
    await again.getByTestId('limit-send').click();
    await expect(again.getByRole('note').last()).toBeVisible({ timeout: 15000 });
    await expect(again).toBeVisible();
});
