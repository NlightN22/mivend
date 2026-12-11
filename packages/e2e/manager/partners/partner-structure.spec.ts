import { test, expect, type Locator, type Page } from '@playwright/test';

import {
    createPartner,
    deactivatePartner,
    importCounterparties,
    linkCounterparty,
    partnerIdByName,
    RUN,
} from '../../fixtures/partners/setup';
import {
    clickAndAwait,
    counterpartyList,
    field,
    openPartner,
    openPartnerTab,
} from '../../fixtures/partners/ui';
import type { PartnerSeedCounterparty } from '../../fixtures/seed-partners';

async function makePartner(name: string, counterparties: PartnerSeedCounterparty[]): Promise<void> {
    await createPartner(counterparties[0].erpId, name);
    const id = await partnerIdByName(name);
    for (const extra of counterparties.slice(1)) await linkCounterparty(id, extra.erpId);
}

async function fillReasonAndContinue(page: Page, reason: string): Promise<void> {
    const dialog = page.getByRole('dialog');
    await field(dialog, 'Reason').getByRole('textbox').fill(reason);
    await dialog.getByRole('button', { name: 'Continue' }).click();
}

function history(page: Page): Locator {
    return page
        .getByRole('main')
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Structure history' }) });
}

async function pickTarget(page: Page, name: string): Promise<void> {
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Partner name').fill(name);
    await dialog
        .getByRole('listitem')
        .filter({ hasText: name })
        .getByRole('button', { name: 'Choose' })
        .click();
}

// Partners cannot be deleted, so each test deactivates the live partners it made.
test.describe('partner structure @on:manager-general-director', () => {
    const live: string[] = [];

    test.afterAll(async () => {
        for (const name of live) await deactivatePartner(await partnerIdByName(name));
    });

    test('a counterparty is moved to another partner and the history records it', async ({
        page,
    }) => {
        const from = `E2E Move From ${RUN}`;
        const to = `E2E Move To ${RUN}`;
        const [a, b, c] = await importCounterparties(`mv${RUN}`, 3);
        await makePartner(from, [a, b]);
        await makePartner(to, [c]);
        live.push(from, to);

        await openPartner(page, from);
        await openPartnerTab(page, 'Structure');
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Move a counterparty' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByPlaceholder('Search by name or tax id').fill(b.shortName);
        await dialog.getByRole('checkbox', { name: new RegExp(b.shortName) }).check();
        await pickTarget(page, to);
        await fillReasonAndContinue(page, 'e2e move');
        await expect(
            dialog.getByText(`From today ${b.shortName} moves from partner`),
        ).toBeVisible();
        await clickAndAwait(
            page,
            dialog.getByRole('button', { name: 'Move', exact: true }),
            'movePartnerCounterparty',
        );

        await expect(main.getByText('The counterparty was moved.')).toBeVisible();
        await expect(main.getByRole('heading', { name: 'Counterparties (1)' })).toBeVisible();
        await expect(counterpartyList(page).getByRole('link', { name: b.shortName })).toHaveCount(
            0,
        );
        await openPartnerTab(page, 'History');
        await expect(history(page).getByText('Counterparty moved')).toBeVisible();
        await expect(history(page).getByText('e2e move', { exact: true })).toBeVisible();

        await openPartner(page, to);
        await openPartnerTab(page, 'Structure');
        await expect(
            page.getByRole('main').getByRole('heading', { name: 'Counterparties (2)' }),
        ).toBeVisible();
        await expect(counterpartyList(page).getByRole('link', { name: b.shortName })).toBeVisible();
    });

    test('a partner is split and the chosen counterparty forms the new partner', async ({
        page,
    }) => {
        const source = `E2E Split Source ${RUN}`;
        const created = `E2E Split New ${RUN}`;
        const [a, b] = await importCounterparties(`sp${RUN}`, 2);
        await makePartner(source, [a, b]);
        live.push(source, created);

        await openPartner(page, source);
        await openPartnerTab(page, 'Structure');
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Split the partner' }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByPlaceholder('Search by name or tax id').fill(b.shortName);
        await dialog.getByRole('checkbox', { name: new RegExp(b.shortName) }).check();
        await field(dialog, 'Name of the new partner').getByRole('textbox').fill(created);
        await fillReasonAndContinue(page, 'e2e split');
        await clickAndAwait(
            page,
            dialog.getByRole('button', { name: 'Split', exact: true }),
            'splitPartner',
        );

        await expect(main.getByText('The new partner was created.')).toBeVisible();
        await expect(main.getByRole('heading', { name: 'Counterparties (1)' })).toBeVisible();
        await openPartnerTab(page, 'History');
        await expect(history(page).getByText('Partner split', { exact: true })).toBeVisible();

        await openPartner(page, created);
        await openPartnerTab(page, 'Structure');
        await expect(counterpartyList(page).getByRole('link', { name: b.shortName })).toBeVisible();
    });

    test('a partner merged into another one is retired and opens the survivor', async ({
        page,
    }) => {
        const retired = `E2E Merge Source ${RUN}`;
        const survivor = `E2E Merge Target ${RUN}`;
        const [a, b] = await importCounterparties(`mg${RUN}`, 2);
        await makePartner(retired, [a]);
        await makePartner(survivor, [b]);
        live.push(survivor);

        await openPartner(page, retired);
        await openPartnerTab(page, 'Structure');
        await page
            .getByRole('main')
            .getByRole('button', { name: 'Merge into another partner' })
            .click();
        await pickTarget(page, survivor);
        await fillReasonAndContinue(page, 'e2e merge');
        await clickAndAwait(
            page,
            page.getByRole('dialog').getByRole('button', { name: 'Merge', exact: true }),
            'mergePartners',
        );

        const main = page.getByRole('main');
        await expect(main.getByText(/merged into another one and no longer exists/)).toBeVisible();
        await main.getByRole('link', { name: `Open ${survivor}` }).click();
        await expect(page.getByRole('heading', { level: 1, name: survivor })).toBeVisible();
        await openPartnerTab(page, 'Structure');
        await expect(main.getByRole('heading', { name: 'Counterparties (2)' })).toBeVisible();
        await openPartnerTab(page, 'History');
        await expect(history(page).getByText('Partners merged', { exact: true })).toBeVisible();
    });

    test('a reason is required before the operation can continue', async ({ page }) => {
        const name = `E2E Reason Check ${RUN}`;
        const [a, b] = await importCounterparties(`rs${RUN}`, 2);
        await makePartner(name, [a, b]);
        live.push(name);

        await openPartner(page, name);
        await openPartnerTab(page, 'Structure');
        await page
            .getByRole('main')
            .getByRole('button', { name: 'Merge into another partner' })
            .click();
        const dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('button', { name: 'Continue' })).toBeDisabled();
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toBeHidden();
    });
});
