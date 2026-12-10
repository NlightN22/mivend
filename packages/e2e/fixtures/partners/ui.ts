import { expect, type Locator, type Page } from '@playwright/test';

export const MANAGER_NAME = 'Petr Manager';

// ui-kit form fields wrap a label and a control without binding them, so the field is found by its label text.
export function field(scope: Locator, label: string): Locator {
    return scope
        .locator('.mv-field')
        .filter({ has: scope.page().locator('label', { hasText: label }) });
}

// MvSelect is a native select for short lists and a search picker above eight options.
export async function choose(page: Page, scope: Locator, optionLabel: string): Promise<void> {
    const control = scope.locator('select, button[aria-haspopup="listbox"]').first();
    if ((await control.evaluate(el => el.tagName)) === 'SELECT') {
        await control.selectOption({ label: optionLabel });
        return;
    }
    await control.click();
    await page.getByTestId('search-select-option').filter({ hasText: optionLabel }).click();
}

export async function openPartner(page: Page, name: string): Promise<void> {
    await page.goto(`/partners?psearch=${encodeURIComponent(name)}`);
    const row = page.getByRole('main').getByRole('row').filter({ hasText: name });
    await row.getByText(name, { exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}
