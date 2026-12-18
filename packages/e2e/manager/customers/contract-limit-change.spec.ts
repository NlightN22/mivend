import { test, expect, type Locator, type Page } from '@playwright/test';

import { createPartner, managerId } from '../../fixtures/partners/setup';
import { CONTRACTS_COUNTERPARTY, LIMIT_CONTRACT_ERP_ID } from '../../fixtures/seed-contracts';
import { adminGql } from '../../helpers/api';
import { directorToken, findSeededContract } from '../../helpers/contracts';

const JUSTIFICATION =
    'The client opened a second shop and orders more every month, paying on time.';

let contractId = '';

// A contract limit changes through the credit request of the counterparty's partner.
test.beforeAll(async () => {
    const contract = await findSeededContract(LIMIT_CONTRACT_ERP_ID);
    contractId = contract.id;
    const current = await adminGql<{ counterparty: { currentPartner: { id: string } | null } }>(
        `query($c: ID!) { counterparty(id: $c) { currentPartner { id } } }`,
        { c: contract.counterpartyId },
        await directorToken(),
    );
    if (!current.data.counterparty.currentPartner) {
        await createPartner(
            CONTRACTS_COUNTERPARTY.erpId,
            `E2E Partner Limits ${Date.now()}`,
            await managerId('Petr', 'Manager'),
        );
    }
});

async function openFromContract(page: Page): Promise<Locator> {
    await page.goto(`/contracts/${contractId}`);
    await page.getByTestId('contract-limit').click();
    await page.waitForURL(url => url.searchParams.get('creditContract') === contractId);
    const form = page.getByTestId('partner-credit-form');
    await expect(form.getByTestId('partner-credit-lines')).toContainText('E2E limit contract', {
        timeout: 15000,
    });
    return form;
}

async function fillRequest(form: Locator): Promise<void> {
    await form
        .locator(
            'input[data-testid=partner-credit-amount], [data-testid=partner-credit-amount] input',
        )
        .fill('200000');
    await form
        .locator('input[data-testid=partner-credit-days], [data-testid=partner-credit-days] input')
        .fill('30');
    const line = form.getByTestId('partner-credit-lines').locator('input');
    await line.nth(0).fill('120000');
    // The counterparty term is its main contract's (none), and a contract may not exceed it.
    await line.nth(1).fill('0');
    await form.getByTestId('limit-justification').fill(JUSTIFICATION);
}

test('a filed limit change from the contract card is listed for the partner and blocks a second one @on:manager-general-director', async ({
    page,
}) => {
    const form = await openFromContract(page);
    const send = form.getByTestId('partner-credit-send');
    await expect(send).toBeDisabled();
    await fillRequest(form);
    await expect(send).toBeEnabled({ timeout: 15000 });
    await send.click();

    await expect(form).toHaveCount(0, { timeout: 15000 });
    const requests = page.getByTestId('partner-credit-requests');
    await expect(requests.locator('[data-testid^="partner-credit-request-"]')).toHaveCount(1, {
        timeout: 15000,
    });

    const again = await openFromContract(page);
    await fillRequest(again);
    await again.getByTestId('partner-credit-send').click();
    await expect(again).toContainText('already waiting for approval', { timeout: 15000 });
});
