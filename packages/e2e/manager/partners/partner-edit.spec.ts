import { test, expect } from '@playwright/test';

import { PARTNER_EDITABLE, PARTNER_UNMANAGED } from '../../fixtures/seed-partners';
import {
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
    field,
    loadUntil,
    openPartner,
} from '../../fixtures/partners/ui';

test.describe('edit a partner @on:manager-general-director', () => {
    test.describe.configure({ timeout: 90_000 });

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

        const row = main.getByRole('row').filter({ hasText: renamed });
        await loadUntil(page, `/partners?psearch=${encodeURIComponent(renamed)}`, fast =>
            fast(row).toContainText('Inactive'),
        );
    });

    test('a manager is assigned to a partner without one and then changed', async ({ page }) => {
        await openPartner(page, PARTNER_UNMANAGED.name);
        const responsible = page.getByRole('main').locator('.partner-responsible');
        await expect(responsible.getByText('Not assigned')).toBeVisible();
        await responsible.getByRole('button', { name: 'Change owner' }).click();
        const dialog = page.getByRole('dialog');
        await choose(page, dialog, MANAGER_NAME);
        await clickAndAwait(
            page,
            dialog.getByRole('button', { name: 'Assign' }),
            'setPartnerOwner',
        );
        await expect(responsible.getByText(MANAGER_NAME, { exact: true })).toBeVisible();
        await expect(responsible.getByRole('button', { name: 'Change owner' })).toBeVisible();
        await expect
            .poll(async () => (await partnerState(unmanagedId)).responsibleAdministratorId)
            .not.toBeNull();

        const noManager = page.getByRole('main').getByRole('button', { name: 'No manager' });
        await loadUntil(page, '/partners', fast => fast(noManager).toBeVisible());
        await noManager.click();
        await expect(
            page.getByRole('main').getByRole('row').filter({ hasText: PARTNER_UNMANAGED.name }),
        ).toHaveCount(0);
    });
});
