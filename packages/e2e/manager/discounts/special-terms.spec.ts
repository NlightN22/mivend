import { test, expect, type Page } from '@playwright/test';

import { adminGql } from '../../helpers/api';
import { directorToken, findSeededContract } from '../../helpers/contracts';
import { CONTRACTS_COUNTERPARTY, LIMIT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';

const ROWS = '.mv-advanced-data-table__grid tbody tr';

let commitmentId = '';
let commitmentNumber = '';

test.beforeAll(async () => {
    const contract = await findSeededContract(LIMIT_CONTRACT_ERP_ID);
    const added = await adminGql<{ createContractCommitment: { id: string; number: string } }>(
        `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id number } }`,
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
    commitmentId = added.data.createContractCommitment.id;
    commitmentNumber = added.data.createContractCommitment.number;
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
    await expect(page.getByText('Commitment', { exact: true })).toBeVisible({ timeout: 15000 });
    await page
        .locator('.discount-grant-commitment label')
        .first()
        .locator('select, [role="combobox"], .mv-select')
        .first()
        .click();
    await page.getByRole('option', { name: /.*/ }).first().click();
    await page.getByText(new RegExp(commitmentNumber)).first().click();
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
