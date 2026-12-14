import { test, expect, type Page } from '@playwright/test';

import { INN_MISSING } from '../../fixtures/seed-inn';
import {
    deactivatePartner,
    importCounterparties,
    attemptKey,
    partnerIdByName,
} from '../../fixtures/partners/setup';
import {
    MANAGER_NAME,
    choose,
    clickAndAwait,
    counterpartyList,
    field,
    loadUntil,
    openPartnerTab,
} from '../../fixtures/partners/ui';

async function pickCounterparty(page: Page, shortName: string): Promise<void> {
    const main = page.getByRole('main');
    await main.getByPlaceholder('Name or tax id').fill(shortName);
    const row = main.getByRole('listitem').filter({ hasText: shortName });
    await expect(row).toHaveCount(1);
    await row.getByRole('button', { name: 'Choose' }).click();
}

test.describe('partner creation wizard @on:manager-general-director', () => {
    test.describe.configure({ timeout: 120_000 });
    let created: string | null = null;

    test.afterAll(async () => {
        if (created) await deactivatePartner(await partnerIdByName(created));
    });

    test('a counterparty with a valid tax id becomes a partner with a manager and opens on Overview', async ({
        page,
    }) => {
        const name = `E2E Partner Created ${attemptKey()}`;
        const [fresh] = await importCounterparties(`cr${attemptKey()}`, 1);
        const main = page.getByRole('main');
        await loadUntil(page, '/partners/new', fast =>
            fast(main.getByPlaceholder('Name or tax id')).toBeVisible(),
        );
        await pickCounterparty(page, fresh.shortName);
        await main.getByRole('button', { name: 'Next' }).click();
        await expect(
            main.getByText('A partner without a site appears in Data quality', { exact: false }),
        ).toBeVisible();
        await main.getByRole('button', { name: 'Next' }).click();

        const nameField = field(main, 'Name').getByRole('textbox');
        await expect(nameField).toHaveValue(fresh.shortName);
        const create = main.getByRole('button', { name: 'Create partner' });
        await expect(create).toBeDisabled();
        await expect(
            main.getByRole('status').filter({ hasText: 'Choose the responsible manager.' }).first(),
        ).toBeVisible();

        await nameField.fill(name);
        await choose(page, field(main, 'Account owner'), MANAGER_NAME);
        await expect(create).toBeEnabled();
        await clickAndAwait(page, create, 'createPartner');
        created = name;
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expect(
            main
                .getByRole('navigation', { name: 'Partner sections' })
                .getByRole('link', { name: 'Overview', exact: true }),
        ).toHaveAttribute('aria-current', 'page');

        await openPartnerTab(page, 'Structure');
        await expect(main.getByRole('heading', { name: 'Counterparties (1)' })).toBeVisible();
        await expect(
            counterpartyList(page).getByRole('link', { name: fresh.shortName }),
        ).toBeVisible();
    });
});

test.describe('partner creation wizard refusals @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('step 1 cannot be left without a counterparty', async ({ page }) => {
        const main = page.getByRole('main');
        await loadUntil(page, '/partners/new', fast =>
            fast(main.getByRole('button', { name: 'Next' })).toBeDisabled(),
        );
        await expect(main.getByText('Choose a counterparty.').first()).toBeVisible();
        await expect(page).toHaveURL(/\/partners\/new$/);
    });

    test('a counterparty without a valid tax id is refused with the reason', async ({ page }) => {
        const main = page.getByRole('main');
        await loadUntil(page, '/partners/new', fast =>
            fast(main.getByPlaceholder('Name or tax id')).toBeVisible(),
        );
        await main.getByPlaceholder('Name or tax id').fill(INN_MISSING.shortName);
        const row = main.getByRole('listitem').filter({ hasText: INN_MISSING.shortName });
        await expect(row).toContainText('No valid tax id');
        await expect(row.getByRole('button', { name: 'Choose' })).toBeDisabled();
        await expect(main.getByRole('button', { name: 'Next' })).toBeDisabled();
        await expect(page).toHaveURL(/\/partners\/new$/);
    });
});
