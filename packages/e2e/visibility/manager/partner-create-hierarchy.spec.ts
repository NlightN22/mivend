import { expect, test, type Browser } from '@playwright/test';

import { SUPERADMIN } from '../../fixtures/accounts';
import { attemptKey } from '../../fixtures/partners/setup';
import { choose, clickAndAwait, field } from '../../fixtures/partners/ui';
import { clientName } from '../../fixtures/visibility/plan';
import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { openManagerAs } from '../session';

// The head of department A owns, through the employee-manager hierarchy, a manager of department B; the partner of a
// client the head sees is owned by that subordinate (the read-back inside the mutation). Clients with a portal login
// already have a seeded partner, so the wizard is run on the ones without.
const SUBORDINATE = 'E2E Vis manager-b';

interface CreatedPartner {
    id: string;
    name: string;
}

// Cleanup runs as superadmin by the URL id: the director cannot find a partner owned outside its hierarchy.
async function deactivateAsSuperadmin({ id, name }: CreatedPartner): Promise<void> {
    await adminGql(
        'mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id } }',
        { id, i: { name, status: 'inactive' } },
        await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password),
    );
}

async function createPartnerAs(
    browser: Browser,
    actor: 'head-a' | 'manager-a',
    client: 'a-free' | 'a-spare',
    owner: string,
    chooseOwner: boolean,
): Promise<CreatedPartner> {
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
        if (chooseOwner) {
            await choose(page, field(main, 'Account owner'), owner);
        } else {
            await expect(
                main.getByText('You become the responsible manager of this partner.'),
            ).toBeVisible();
            await expect(field(main, 'Account owner')).toHaveCount(0);
        }
        await clickAndAwait(
            page,
            main.getByRole('button', { name: 'Create partner' }),
            'createPartner',
        );
        await expect(page).toHaveURL(/\/partners\/\d+$/);
        await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
        await expect(page.getByTestId('partner-owner')).toContainText(owner);
        return { id: page.url().match(/\/partners\/(\d+)$/)![1], name };
    } finally {
        await s.context.close();
    }
}

test.describe('partner creation for a subordinate of another department', () => {
    test.describe.configure({ timeout: 120_000 });
    const created: CreatedPartner[] = [];

    test.afterAll(async () => {
        for (const partner of created) await deactivateAsSuperadmin(partner);
    });

    test('a department head creates a partner owned by a subordinate from another department', async ({
        browser,
    }) => {
        created.push(await createPartnerAs(browser, 'head-a', 'a-free', SUBORDINATE, true));
    });

    test('a manager without the edit right owns the partner they create and cannot pick another owner', async ({
        browser,
    }) => {
        created.push(
            await createPartnerAs(browser, 'manager-a', 'a-spare', 'E2E Vis manager-a', false),
        );
    });
});
