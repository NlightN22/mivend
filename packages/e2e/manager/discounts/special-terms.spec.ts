import { test, expect, type Page } from '@playwright/test';

import { adminGql } from '../../helpers/api';
import { directorToken, findSeededContract } from '../../helpers/contracts';
import { CONTRACTS_COUNTERPARTY, LIMIT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';

const ROWS = '.mv-advanced-data-table__grid tbody tr';

let commitmentId = '';
let contractName = '';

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
    const listed = await adminGql<{ contracts: { id: string; name: string }[] }>(
        `query($c: ID!) { contracts(counterpartyId: $c) { id name } }`,
        { c: contract.counterpartyId },
        await directorToken(),
    );
    contractName = listed.data.contracts.find(c => c.id === contract.id)?.name ?? '';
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
    await expect(page.locator('.discount-grant-form select option')).not.toHaveCount(1, {
        timeout: 15000,
    });
    await page.getByRole('button', { name: 'Price type' }).click();
    await page.getByTestId('search-select-option').first().click();
    await expect(page.getByRole('button', { name: 'Price type' })).not.toHaveText(
        /Select a price type/,
    );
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
    await page.getByRole('button', { name: 'Contract', exact: true }).click();
    await page
        .getByTestId('search-select-option')
        .filter({ hasText: contractName })
        .first()
        .click();
    const commitments = page.locator('.discount-grant-commitment select');
    await expect(commitments).toBeVisible({ timeout: 15000 });
    await commitments.selectOption(commitmentId);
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
