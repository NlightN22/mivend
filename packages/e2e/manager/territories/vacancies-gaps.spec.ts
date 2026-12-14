import { test, expect } from '@playwright/test';

import { expectAdminRead } from '../../helpers/admin-response';
import { collectConsoleErrors } from '../../helpers/console-errors';

test.describe('territory worklists @on:manager-general-director @read-only', () => {
    test('the vacancies page loads its list', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        const read = expectAdminRead(page, 'TerritoryVacanciesPage');
        await page.goto('/territory-vacancies');
        const main = page.getByRole('main');
        await expect(
            main.getByRole('heading', {
                level: 1,
                name: 'Vacancies with an area of responsibility',
            }),
        ).toBeVisible();
        await read();
        await expect(main.getByText('The vacancies could not load')).toHaveCount(0);
        expect(errors).toEqual([]);
    });

    test('the gaps and overlaps page loads both reports', async ({ page }) => {
        const errors = collectConsoleErrors(page);
        const overlaps = expectAdminRead(page, 'TerritoryProductOverlaps');
        const gaps = expectAdminRead(page, 'PartnerProductGaps');
        await page.goto('/territory-gaps');
        const main = page.getByRole('main');
        await expect(
            main.getByRole('heading', { level: 1, name: 'Gaps and overlaps' }),
        ).toBeVisible();
        await expect(
            main.getByRole('heading', { level: 2, name: 'Overlaps between territories' }),
        ).toBeVisible();
        await expect(
            main.getByRole('heading', { level: 2, name: 'Partners with gaps' }),
        ).toBeVisible();
        await overlaps();
        await gaps();
        await expect(main.getByText(/(overlaps|gaps) could not load/)).toHaveCount(0);
        expect(errors).toEqual([]);
    });
});
