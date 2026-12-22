import { expect, test } from '@playwright/test';

import { deactivatePartner, partnerIdByName, attemptKey } from '../../fixtures/partners/setup';
import { choose, clickAndAwait, field } from '../../fixtures/partners/ui';
import { clientName } from '../../fixtures/visibility/plan';
import { openManagerAs } from '../session';

// The head of department A owns, through the employee-manager hierarchy, a manager of department B; his client is
// visible to the head and the partner is created for that subordinate (the read-back inside the mutation).
const SUBORDINATE = 'E2E Vis manager-b';

test.describe('partner creation for a subordinate of another department', () => {
    test.describe.configure({ timeout: 120_000 });
    let created: string | null = null;

    test.afterAll(async () => {
        if (created) await deactivatePartner(await partnerIdByName(created));
    });

    test('a department head creates a partner of a subordinate client from another department', async ({
        browser,
    }) => {
        const s = await openManagerAs(browser, 'head-a');
        try {
            const page = s.page;
            const main = page.getByRole('main');
            const name = `E2E Hierarchy Partner ${attemptKey()}`;
            await page.goto('/partners/new');
            await main.getByPlaceholder('Name or tax id').fill(clientName('b-own'));
            const row = main.getByRole('listitem').filter({ hasText: clientName('b-own') });
            await expect(row).toHaveCount(1);
            await row.getByRole('button', { name: 'Choose' }).click();
            await main.getByRole('button', { name: 'Next' }).click();
            await main.getByRole('button', { name: 'Next' }).click();
            await field(main, 'Name').getByRole('textbox').fill(name);
            await choose(page, field(main, 'Account owner'), SUBORDINATE);
            await clickAndAwait(
                page,
                main.getByRole('button', { name: 'Create partner' }),
                'createPartner',
            );
            created = name;
            await expect(page).toHaveURL(/\/partners\/\d+$/);
            await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        } finally {
            await s.context.close();
        }
    });
});
