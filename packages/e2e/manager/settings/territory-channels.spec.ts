import { test, expect, type Page } from '@playwright/test';

const CHANNEL = `e2e-channel-${Date.now()}`;

async function gql<T>(page: Page, query: string, variables: object = {}): Promise<T> {
    const res = await page.request.post('/admin-api', { data: { query, variables } });
    const body = (await res.json()) as { data?: T; errors?: { message: string }[] };
    if (body.errors?.length) throw new Error(body.errors[0].message);
    return body.data as T;
}

async function deactivateChannel(page: Page): Promise<void> {
    const data = await gql<{ salesChannels: { items: { id: string; name: string }[] } }>(
        page,
        'query { salesChannels(options: { take: 200 }) { items { id name } } }',
    );
    const channel = data.salesChannels.items.find(c => c.name === CHANNEL);
    if (channel) {
        await gql(
            page,
            'mutation($id: ID!) { setSalesChannelActive(id: $id, active: false) { id } }',
            {
                id: channel.id,
            },
        );
    }
}

test.describe
    .serial('territory pages without and with a sales channel @on:manager-general-director', () => {
    test.afterAll(async ({ browser }) => {
        const context = await browser.newContext({
            storageState: test.info().project.use.storageState as string,
        });
        const page = await context.newPage();
        await page.goto('/');
        await deactivateChannel(page);
        await context.close();
    });

    test('with no active channel both pages say so instead of claiming full coverage (negative)', async ({
        page,
    }) => {
        for (const path of ['/territory-coverage', '/territories']) {
            await page.goto(path);
            const main = page.getByRole('main');
            await expect(main.getByText('No sales channel yet')).toBeVisible({ timeout: 15000 });
            await expect(main.getByText('Every counterparty has a territory')).toHaveCount(0);
        }
    });

    test('a created channel replaces the notice with the watched-groups hint, no false full coverage (positive)', async ({
        page,
    }) => {
        await page.goto('/settings/sales-channels');
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Create channel' }).click();
        await page.getByRole('dialog').getByRole('textbox').fill(CHANNEL);
        await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
        await expect(main.getByText(CHANNEL)).toBeVisible({ timeout: 15000 });

        await page.goto('/territory-coverage');
        await expect(page.getByRole('main').getByText('No group is watched yet.')).toBeVisible({
            timeout: 15000,
        });
        await expect(page.getByText('No sales channel yet')).toHaveCount(0);
        await expect(page.getByText('Every counterparty has a territory')).toHaveCount(0);
    });
});
