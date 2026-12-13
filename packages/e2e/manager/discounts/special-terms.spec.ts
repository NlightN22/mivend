import { test, expect, type Page } from '@playwright/test';

import { adminGql } from '../../helpers/api';
import { directorToken, findSeededContract } from '../../helpers/contracts';
import { CONTRACTS_COUNTERPARTY, LIMIT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';

const ROWS = '.mv-advanced-data-table__grid tbody tr';

let commitmentId = '';
let contractId = '';

test.beforeAll(async () => {
    const contract = await findSeededContract(LIMIT_CONTRACT_ERP_ID);
    const added = await adminGql<{ createContractCommitment: { id: string } }>(
        `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id } }`,
        {
            i: {
                contractId: contract.id,
                kind: 'volume',
                scope: 'contract',
                target: '777',
                mode: 'enforced',
                reason: 'e2e special terms',
            },
        },
        await directorToken(),
    );
    contractId = contract.id;
    commitmentId = added.data.createContractCommitment.id;
});

test.afterAll(async () => {
    if (!commitmentId) return;
    await adminGql(
        `mutation($id: ID!, $r: String) { deactivateContractCommitment(id: $id, reason: $r) { id } }`,
        { id: commitmentId, r: 'e2e cleanup' },
        await directorToken(),
    );
});

async function openForm(page: Page, title: string): Promise<void> {
    await page.goto('/discounts?source=requests');
    await page.getByRole('button', { name: 'New discount grant' }).click();
    await page.getByPlaceholder('Optional name of the terms', { exact: false }).fill(title);
    await page.locator('input[type="number"]').fill('3');
    const priceType = page.locator('.discount-grant-form select').first();
    await expect(priceType.locator('option')).not.toHaveCount(1, { timeout: 15000 });
    await priceType.selectOption({ index: 1 });
    const dates = page.locator('.mv-date-field__input');
    const ddmmyyyy = (offset: number): string =>
        new Date(Date.now() + offset * 86_400_000)
            .toISOString()
            .slice(0, 10)
            .split('-')
            .reverse()
            .join('.');
    await dates.first().fill(ddmmyyyy(0));
    await dates.last().fill(ddmmyyyy(30));
    await page
        .getByPlaceholder('Search by counterparty name or INN...')
        .fill(CONTRACTS_COUNTERPARTY.shortName);
    await page.getByText(`${CONTRACTS_COUNTERPARTY.shortName} LLC`).first().click();
    await page.getByPlaceholder('Required', { exact: false }).last().fill('e2e special terms');
}

test('a filing with neither a commitment nor a reason is refused with the reason in words @on:manager-general-director', async ({
    page,
}) => {
    await page.goto('/discounts?source=requests');
    const before = await page.locator(ROWS).count();
    await openForm(page, 'e2e-no-link');
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByText(/commitment link or a reason/i)).toBeVisible({ timeout: 15000 });
    await page.goto('/discounts?source=requests');
    await expect(page.locator(ROWS)).toHaveCount(before);
});

test('a filing with a commitment of the picked counterparty is accepted and listed @on:manager-general-director', async ({
    page,
}) => {
    await openForm(page, 'e2e-with-link');
    const selects = page.locator('.discount-grant-commitment select');
    await expect(selects.first()).toBeVisible({ timeout: 15000 });
    await selects.first().selectOption(contractId);
    await expect(selects.nth(1)).toBeVisible({ timeout: 15000 });
    await selects.nth(1).selectOption(commitmentId);
    await page.getByRole('button', { name: 'Submit for approval' }).click();
    await expect(page.getByText(/commitment link or a reason/i)).toHaveCount(0);
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 15000 });
});

test('the form has no horizontal scroll on a phone @on:manager-general-director @read-only', async ({
    page,
}) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto('/discounts?source=requests');
    await page.getByRole('button', { name: 'New discount grant' }).click();
    await expect(page.getByText('Reason for terms without a commitment')).toBeVisible({
        timeout: 15000,
    });
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
});
