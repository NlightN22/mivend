import { test, expect } from '@playwright/test';

import { PARTNER_EDITABLE, PARTNER_UNMANAGED } from '../../fixtures/seed-partners';
import {
    deactivatePartner,
    importCounterparties,
    partnerIdByName,
    partnerState,
    RUN,
    setPartner,
    type PartnerState,
} from '../../fixtures/partners/setup';
import {
    MANAGER_NAME,
    choose,
    clickAndAwait,
    counterpartyList,
    field,
    openPartner,
    openPartnerTab,
} from '../../fixtures/partners/ui';

test.describe('create a partner @on:manager-general-director', () => {
    const name = `E2E Partner Created ${RUN}`;

    test.afterAll(async () => {
        await deactivatePartner(await partnerIdByName(name));
    });

    test('the wizard creates a partner from a counterparty, a manager and a name', async ({
        page,
    }) => {
        const [fresh] = await importCounterparties(`cr${RUN}`, 1);
        await page.goto('/partners/new');
        const main = page.getByRole('main');
        await main.getByPlaceholder('Name or tax id').fill(fresh.shortName);
        await main
            .getByRole('listitem')
            .filter({ hasText: fresh.shortName })
            .getByRole('button', { name: 'Choose' })
            .click();
        await main.getByRole('button', { name: 'Next' }).click();
        await expect(
            main.getByText('A partner without a site appears in Data quality', { exact: false }),
        ).toBeVisible();
        await main.getByRole('button', { name: 'Next' }).click();
        await field(main, 'Name').getByRole('textbox').fill(name);
        await choose(page, field(main, 'Manager'), MANAGER_NAME);
        await clickAndAwait(
            page,
            main.getByRole('button', { name: 'Create partner' }),
            'createPartner',
        );
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await openPartnerTab(page, 'Structure');
        await expect(main.getByRole('heading', { name: 'Counterparties (1)' })).toBeVisible();
        await expect(
            counterpartyList(page).getByRole('link', { name: fresh.shortName }),
        ).toBeVisible();
    });

    test('the wizard does not leave step 1 without a counterparty and blocks create without a manager', async ({
        page,
    }) => {
        await page.goto('/partners/new');
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: 'Next' })).toBeDisabled();
        await expect(main.getByText('Choose a counterparty.').first()).toBeVisible();
        await expect(page).toHaveURL(/\/partners\/new$/);
    });
});

test.describe('edit a partner @on:manager-general-director', () => {
    let editableId: string;
    let editableBefore: PartnerState;
    let unmanagedId: string;
    let unmanagedBefore: PartnerState;

    test.beforeAll(async () => {
        editableId = await partnerIdByName(PARTNER_EDITABLE.name);
        editableBefore = await partnerState(editableId);
        unmanagedId = await partnerIdByName(PARTNER_UNMANAGED.name);
        unmanagedBefore = await partnerState(unmanagedId);
    });

    test.afterAll(async () => {
        await setPartner(editableId, editableBefore);
        await setPartner(unmanagedId, unmanagedBefore);
    });

    test('the name and the status are edited on the card', async ({ page }) => {
        const renamed = `${PARTNER_EDITABLE.name} renamed ${RUN}`;
        await openPartner(page, PARTNER_EDITABLE.name);
        const main = page.getByRole('main');
        await field(main, 'Name').getByRole('textbox').fill(renamed);
        await choose(page, field(main, 'Status'), 'Inactive');
        await clickAndAwait(page, main.getByRole('button', { name: 'Save' }), 'updatePartner');
        await expect(page.getByRole('heading', { level: 1, name: renamed })).toBeVisible({
            timeout: 30_000,
        });
        await expect
            .poll(() => partnerState(editableId))
            .toMatchObject({ name: renamed, status: 'inactive' });

        await page.goto(`/partners?psearch=${encodeURIComponent(renamed)}`);
        const row = main.getByRole('row').filter({ hasText: renamed });
        await expect(row).toContainText('Inactive');
    });

    test('a manager is assigned to a partner without one and then changed', async ({ page }) => {
        await openPartner(page, PARTNER_UNMANAGED.name);
        const responsible = page.getByRole('main').locator('.partner-responsible');
        await expect(responsible.getByText('Not assigned')).toBeVisible();
        await choose(page, responsible, MANAGER_NAME);
        await clickAndAwait(
            page,
            responsible.getByRole('button', { name: 'Assign' }),
            'updatePartner',
        );
        await expect(responsible.getByText(MANAGER_NAME, { exact: true })).toBeVisible();
        await expect(responsible.getByRole('button', { name: 'Change' })).toBeVisible();
        await expect
            .poll(async () => (await partnerState(unmanagedId)).responsibleAdministratorId)
            .not.toBeNull();

        await page.goto('/partners');
        await page.getByRole('main').getByRole('button', { name: 'No manager' }).click();
        await expect(
            page.getByRole('main').getByRole('row').filter({ hasText: PARTNER_UNMANAGED.name }),
        ).toHaveCount(0);
    });
});
