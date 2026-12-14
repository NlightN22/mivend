import { test, expect } from '@playwright/test';

import { directorToken } from '../../fixtures/territories/setup';
import { adminGql } from '../../helpers/api';
import { collectConsoleErrors } from '../../helpers/console-errors';

test.describe('planning model composition policy @on:manager-general-director @read-only', () => {
    test('the models list shows the composition column', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        await page.goto('/planning/models');
        const main = page.getByRole('main');
        await expect(
            main.getByRole('heading', { level: 1, name: 'Planning models' }),
        ).toBeVisible();
        await expect(main.getByRole('columnheader', { name: 'Composition' })).toBeVisible();
        expect(errors).toEqual([]);
    });

    test('the card of the system model shows its policy read-only', async ({ page }) => {
        const { data } = await adminGql<{ planningModel: { id: string } }>(
            'query { planningModel(code: "system-territory") { id } }',
            undefined,
            await directorToken(),
        );
        const errors = collectConsoleErrors(page);
        await page.goto(`/planning/models/${data.planningModel.id}`);
        const main = page.getByRole('main');
        await expect(main.getByRole('heading', { name: 'Composition policy' })).toBeVisible();
        await expect(main.getByText(/^(Fixed|Dynamic|Hybrid)$/)).toBeVisible();
        await expect(main.getByRole('combobox')).toHaveCount(0);
        expect(errors).toEqual([]);
    });
});
