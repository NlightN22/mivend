import { test, expect, type Page } from '@playwright/test';

import { adminGql } from '../../helpers/api';
import { directorToken, findSeededContract, TERMS_COUNTERPARTY_INN } from '../../helpers/contracts';
import { createPartner, managerId } from '../../fixtures/partners/setup';
import { TERMS_CONTRACT_ERP_ID, TERMS_COUNTERPARTY } from '../../fixtures/seed-contracts';

const ROWS = '.mv-advanced-data-table__grid tbody tr';

let commitmentId = '';
let contractName = '';

test.beforeAll(async () => {
    const contract = await findSeededContract(TERMS_CONTRACT_ERP_ID, TERMS_COUNTERPARTY_INN);
    counterpartyId = contract.counterpartyId;
    const current = await adminGql<{ counterparty: { currentPartner: { id: string } | null } }>(
        `query($c: ID!) { counterparty(id: $c) { currentPartner { id } } }`,
        { c: counterpartyId },
        await directorToken(),
    );
    if (!current.data.counterparty.currentPartner) {
        await createPartner(
            TERMS_COUNTERPARTY.erpId,
            `E2E Partner Terms ${Date.now()}`,
            await managerId('Petr', 'Manager'),
        );
    }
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

const NEW_PAGE = '/commercial-terms/special-terms/new';
const DETAIL_URL = /\/commercial-terms\/special-terms\/(?!new)[^/?]+$/;

let counterpartyId = '';

const field = (page: Page, name: string) => page.locator(`#special-terms-field-${name}`);
const pickedCounterparty = (page: Page) =>
    field(page, 'counterpartyIds').getByRole('checkbox', {
        name: new RegExp(TERMS_COUNTERPARTY.shortName),
    });

// The standard form label is not bound to the select, so the field is found by its label text.
const selectOf = (page: Page, label: string) =>
    page
        .locator('.mv-field')
        .filter({ has: page.locator('.mv-field__label', { hasText: new RegExp(`^${label}`) }) })
        .locator('select');

const ddmmyyyy = (offset: number): string =>
    new Date(Date.now() + offset * 86_400_000)
        .toISOString()
        .slice(0, 10)
        .split('-')
        .reverse()
        .join('.');

async function fillForm(page: Page, title: string): Promise<void> {
    await page.goto(`${NEW_PAGE}?counterparty=${counterpartyId}`);
    await expect(pickedCounterparty(page)).toBeChecked({ timeout: 15000 });
    await page.getByPlaceholder('Optional name of the terms').fill(title);
    await field(page, 'percent').locator('input').fill('3');
    const priceType = field(page, 'priceTypeCode').getByRole('button');
    await priceType.click();
    await page.getByTestId('search-select-option').nth(1).click();
    await expect(priceType).not.toHaveText(/Select a price type/);
    const dates = page.locator('.mv-date-field__input');
    await dates.first().fill(ddmmyyyy(0));
    await dates.last().fill(ddmmyyyy(30));
    await field(page, 'justification').locator('textarea').fill('e2e special terms');
}

test('a filing without a commitment level is refused with the reason in words @on:manager-general-director', async ({
    page,
}) => {
    await page.goto('/discounts?source=requests');
    await expect(page.locator(ROWS).first()).toBeVisible({ timeout: 15000 });
    const before = await page.locator(ROWS).count();
    await fillForm(page, 'e2e-no-link');
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page.getByText('Choose the commitment level').first()).toBeVisible({
        timeout: 15000,
    });
    await expect(page).toHaveURL(/\/special-terms\/new\?/);
    await page.goto('/discounts?source=requests');
    await expect(page.locator(ROWS)).toHaveCount(before);
});

test('a filing with a commitment of the picked counterparty is accepted and opens its page @on:manager-general-director', async ({
    page,
}) => {
    await fillForm(page, 'e2e-with-link');
    const contractSelect = selectOf(page, 'Contract');
    const option = contractSelect.getByRole('option', { name: new RegExp(`· ${contractName}$`) });
    await contractSelect.selectOption({ label: (await option.textContent()) ?? '' });
    await selectOf(page, 'Commitment level').selectOption('customer-signed');
    const commitments = selectOf(page, 'Commitment(?! level)');
    await expect(commitments).toBeVisible({ timeout: 15000 });
    await commitments.selectOption(commitmentId);
    await page.getByRole('button', { name: 'Send for approval' }).click();
    await expect(page).toHaveURL(DETAIL_URL, { timeout: 15000 });
    await expect(page.getByText('e2e special terms').first()).toBeVisible({ timeout: 15000 });
});

test('the customer card opens the new page with that counterparty picked @on:manager-general-director @read-only', async ({
    page,
}) => {
    await page.goto(`/customers/${counterpartyId}?tab=discounts&discounts.source=requests`);
    await page.getByRole('button', { name: 'Create special terms' }).click();
    await expect(page).toHaveURL(new RegExp(`${NEW_PAGE}\\?counterparty=${counterpartyId}$`));
    await expect(pickedCounterparty(page)).toBeChecked({ timeout: 15000 });
});

test('the form has no horizontal scroll on a phone @on:manager-general-director @read-only', async ({
    page,
}) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${NEW_PAGE}?counterparty=${counterpartyId}`);
    await expect(page.getByText('Reason for terms without a commitment')).toBeVisible({
        timeout: 15000,
    });
    const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
});
