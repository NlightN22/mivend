import { test, expect, type Locator, type Page } from '@playwright/test';

import { loadUntil } from '../../fixtures/partners/ui';

const sidebar = (page: Page): Locator => page.locator('.mv-app-sidebar');
const children = (page: Page): Locator => sidebar(page).locator('.mv-app-sidebar__sublist a');
const activeChild = (page: Page): Locator =>
    sidebar(page).locator('.mv-app-sidebar__sublist .mv-app-sidebar__link--active');

async function openDesktop(page: Page, path: string): Promise<void> {
    await page.setViewportSize({ width: 1280, height: 800 });
    await loadUntil(page, path, fast => fast(sidebar(page)).toBeVisible());
}

test.describe('Client base menu group @on:manager-general-director @read-only', () => {
    test.describe.configure({ timeout: 60_000 });

    test('the group expands and lists its entries in working order', async ({ page }) => {
        await openDesktop(page, '/');
        const group = sidebar(page).getByRole('button', { name: 'Client base' });
        await expect(group).toHaveAttribute('aria-expanded', 'false');
        await group.click();
        await expect(group).toHaveAttribute('aria-expanded', 'true');
        await expect(children(page)).toHaveText([
            'Partners',
            'Counterparties',
            'Sites',
            'Data quality',
        ]);
    });

    test('there is no top-level Customers or Counterparties entry any more', async ({ page }) => {
        await openDesktop(page, '/');
        const topLevel = sidebar(page).locator('.mv-app-sidebar__list > li > a');
        await expect(topLevel.first()).toBeVisible();
        await expect(topLevel.filter({ hasText: /^(Customers|Counterparties)$/ })).toHaveCount(0);
    });

    test('only the most specific child is highlighted on /partners and on /partners/defects', async ({
        page,
    }) => {
        await openDesktop(page, '/partners');
        await expect(activeChild(page)).toHaveCount(1);
        await expect(activeChild(page)).toHaveText('Partners');

        await loadUntil(page, '/partners/defects', async fast => {
            await fast(activeChild(page)).toHaveCount(1);
            await fast(activeChild(page)).toHaveText('Data quality');
        });
    });

    test('a child opens its page', async ({ page }) => {
        await openDesktop(page, '/');
        await sidebar(page).getByRole('button', { name: 'Client base' }).click();
        await children(page).filter({ hasText: 'Sites' }).click();
        await expect(page).toHaveURL(/\/sites$/);
        await expect(
            page.getByRole('main').getByRole('heading', { level: 1, name: 'Sites' }),
        ).toBeVisible();
        await expect(activeChild(page)).toHaveText('Sites');
    });

    test('the old site defects and partner sync addresses redirect', async ({ page }) => {
        await loadUntil(page, '/partners/site-defects', async fast => {
            await fast(page).toHaveURL(/\/partners\/defects\?tab=sites/);
            await fast(
                page.getByRole('main').getByRole('heading', { level: 1, name: 'Data quality' }),
            ).toBeVisible();
        });

        await loadUntil(page, '/partners/sync', fast =>
            fast(page).toHaveURL(/\/settings\/partner-sync$/),
        );
    });
});

test.describe('Client base menu group without the partners right @on:manager-operator @read-only', () => {
    test('the group has the counterparties entry only', async ({ page }) => {
        await openDesktop(page, '/');
        await sidebar(page).getByRole('button', { name: 'Client base' }).click();
        await expect(children(page)).toHaveText(['Counterparties']);
        for (const name of ['Partners', 'Sites', 'Data quality'])
            await expect(children(page).filter({ hasText: name })).toHaveCount(0);
    });
});
