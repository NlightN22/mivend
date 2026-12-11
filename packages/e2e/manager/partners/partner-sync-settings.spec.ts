import { test, expect, type Locator, type Page } from '@playwright/test';

import { adminGql } from '../../helpers/api';
import { directorToken } from '../../fixtures/partners/setup';
import { choose, clickAndAwait, field } from '../../fixtures/partners/ui';
import { SYNC_EMPTY_GROUP } from '../../fixtures/seed-partners';

const OPTION = `${SYNC_EMPTY_GROUP.name} (0)`;

async function openSync(page: Page): Promise<void> {
    await page.goto('/partners/sync');
    await expect(page.getByRole('heading', { level: 1, name: 'Partner sync' })).toBeVisible();
}

const state = (page: Page): Locator => page.getByRole('main').locator('.partner-sync__state');

// The group is empty, so even the scheduled partner-sync task can create nothing while this is on.
test.describe('partner sync settings @on:manager-general-director', () => {
    test.afterAll(async () => {
        await adminGql(
            'mutation { setPartnerSyncSettings(groupErpId: null) { enabled } }',
            undefined,
            await directorToken(),
        );
    });

    test('the page opens Off with the production note, turns On for a group and Off again', async ({
        page,
    }) => {
        await openSync(page);
        const main = page.getByRole('main');
        await expect(state(page)).toContainText('Off. No partners are created automatically.');
        await expect(
            main.getByText('Turning this on in production is the owner’s decision.'),
        ).toBeVisible();
        await expect(main.getByRole('button', { name: 'Turn off' })).toBeDisabled();

        await choose(page, field(main, 'Counterparty group'), OPTION);
        await field(main, 'Interval between runs').getByRole('spinbutton').fill('30');
        await clickAndAwait(
            page,
            main.getByRole('button', { name: 'Save and turn on' }),
            'setPartnerSyncSettings',
        );
        await expect(state(page)).toContainText(`On for the group ${SYNC_EMPTY_GROUP.name}`);

        await page.reload();
        await expect(state(page)).toContainText(`On for the group ${SYNC_EMPTY_GROUP.name}`);
        await expect(field(main, 'Interval between runs').getByRole('spinbutton')).toHaveValue(
            '30',
        );

        await clickAndAwait(
            page,
            main.getByRole('button', { name: 'Turn off' }),
            'setPartnerSyncSettings',
        );
        await expect(state(page)).toContainText('Off. No partners are created automatically.');
        await page.reload();
        await expect(state(page)).toContainText('Off. No partners are created automatically.');
    });
});

test.describe('partner sync settings without the structure right @read-only', () => {
    test('the navigation has no entry and the page is refused', async ({ page }) => {
        await page.goto('/partners/sync');
        await expect(page).toHaveURL(/\/$/);
        await expect(page.getByRole('link', { name: 'Partner sync' })).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'Partner sync' })).toHaveCount(0);
    });
});
