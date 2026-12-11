import { expect, type Locator, type Page } from '@playwright/test';

export const MANAGER_NAME = 'Petr Manager';

// ui-kit form fields wrap a label and a control without binding them, so the field is found by its label text.
export function field(scope: Locator, label: string): Locator {
    return scope
        .locator('.mv-field')
        .filter({ has: scope.page().locator('label', { hasText: label }) });
}

// MvSelect is a native select for short lists and a search picker above eight options; the options load
// after mount, so wait until either control carries the option before choosing.
export async function choose(page: Page, scope: Locator, optionLabel: string): Promise<void> {
    const trigger = scope.locator('button[aria-haspopup="listbox"]');
    const native = scope.locator('select');
    await expect(trigger.or(native.locator('option', { hasText: optionLabel }))).toHaveCount(1);
    if ((await trigger.count()) === 0) {
        await native.selectOption({ label: optionLabel });
        return;
    }
    await trigger.click();
    await page.getByTestId('search-select-option').filter({ hasText: optionLabel }).click();
}

// The portal access tab repeats the counterparty names, so counterparty links are looked up here only.
export function counterpartyList(page: Page): Locator {
    return page.getByRole('main').locator('.partner-cp__list');
}

export type PartnerTabName =
    | 'Overview'
    | 'Structure'
    | 'Sites'
    | 'Finance'
    | 'Portal access'
    | 'History';

export async function openPartnerTab(page: Page, tab: PartnerTabName): Promise<void> {
    const link = page
        .getByRole('main')
        .getByRole('navigation', { name: 'Partner sections' })
        .getByRole('link', { name: tab, exact: true });
    await link.click();
    await expect(link).toHaveAttribute('aria-current', 'page');
}

// The list is filtered by the name in the URL; a blank first paint is retried once with a fresh load.
export async function openPartner(page: Page, name: string): Promise<void> {
    const cell = page.getByRole('main').getByText(name, { exact: true }).first();
    await expect(async () => {
        await page.goto(`/partners?psearch=${encodeURIComponent(name)}`);
        await expect(cell).toBeVisible({ timeout: 10_000 });
    }).toPass({ timeout: 25_000 });
    await cell.click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

// Clicks and waits for the admin-api call of `operation`, so a hang, an API error and a missing refresh fail differently.
export async function clickAndAwait(page: Page, button: Locator, operation: string): Promise<void> {
    const answered = page.waitForResponse(
        r =>
            r.url().includes('/admin-api') &&
            r.request().method() === 'POST' &&
            (r.request().postData() ?? '').includes(operation),
    );
    await button.click();
    const response = await answered;
    const body = await response.text();
    expect(response.status(), body).toBe(200);
    expect((JSON.parse(body) as { errors?: unknown }).errors, body).toBeUndefined();
}
