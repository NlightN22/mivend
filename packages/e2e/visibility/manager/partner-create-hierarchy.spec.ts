import { expect, test, type Browser } from '@playwright/test';

import { deactivatePartner, partnerIdByName, attemptKey } from '../../fixtures/partners/setup';
import { choose, clickAndAwait, field } from '../../fixtures/partners/ui';
import { clientName } from '../../fixtures/visibility/plan';
import { openManagerAs } from '../session';

// The head of department A owns, through the employee-manager hierarchy, a manager of department B; the partner of a
// client the head sees is owned by that subordinate (the read-back inside the mutation). Clients with a portal login
// already have a seeded partner, so the wizard is run on the ones without.
const SUBORDINATE = 'E2E Vis manager-b';

async function createPartnerAs(
    browser: Browser,
    actor: 'head-a' | 'manager-a',
    client: 'a-free' | 'a-spare',
    owner: string,
): Promise<string> {
    const s = await openManagerAs(browser, actor);
    try {
        const page = s.page;
        const main = page.getByRole('main');
        const name = `E2E Hierarchy Partner ${attemptKey()}`;
        await page.goto('/partners/new');
        await main.getByPlaceholder('Name or tax id').fill(clientName(client));
        const row = main.getByRole('listitem').filter({ hasText: clientName(client) });
        await expect(row).toHaveCount(1);
        await row.getByRole('button', { name: 'Choose' }).click();
        await main.getByRole('button', { name: 'Next' }).click();
        await main.getByRole('button', { name: 'Next' }).click();
        await field(main, 'Name').getByRole('textbox').fill(name);
        await choose(page, field(main, 'Account owner'), owner);
        await clickAndAwait(
            page,
            main.getByRole('button', { name: 'Create partner' }),
            'createPartner',
        );
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        return name;
    } finally {
        await s.context.close();
    }
}

test.describe('partner creation for a subordinate of another department', () => {
    test.describe.configure({ timeout: 120_000 });
    const created: string[] = [];

    test.afterAll(async () => {
        for (const name of created) await deactivatePartner(await partnerIdByName(name));
    });

    test('a department head creates a partner owned by a subordinate from another department', async ({
        browser,
    }) => {
        created.push(await createPartnerAs(browser, 'head-a', 'a-free', SUBORDINATE));
    });

    test('a manager creates a partner of an own client', async ({ browser }) => {
        created.push(await createPartnerAs(browser, 'manager-a', 'a-spare', 'E2E Vis manager-a'));
    });
});
