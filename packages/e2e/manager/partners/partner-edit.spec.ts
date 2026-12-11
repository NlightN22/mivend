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
    openPartner,
} from '../../fixtures/partners/ui';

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
