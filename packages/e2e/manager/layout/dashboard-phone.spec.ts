import { test, expect, type Page } from '@playwright/test';

// Real phones widen the layout when anything is wider than the screen, so the desktop shell appears and the fixed
// bottom nav leaves the screen: emulate a touch device and fill the names with long text.
const PHONE_WIDTHS = [360, 390, 411];
const LONG = 'Очень_длинное_название_без_пробелов_Торговый_Дом_Северная_Компания_123456789';
const LONG_WITH_SPACES =
    'Отдел оптовых продаж запасных частей и сельскохозяйственной техники северного региона';
const NAME_KEYS = new Set([
    'firstName',
    'lastName',
    'customerName',
    'legalName',
    'shortName',
    'title',
]);

function fill(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(fill);
    if (!value || typeof value !== 'object') return value;
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
        if (typeof item === 'string' && item.length > 1 && NAME_KEYS.has(key)) out[key] = LONG;
        else if (key === 'name' && typeof item === 'string' && item.length > 1)
            out[key] = LONG_WITH_SPACES;
        else out[key] = fill(item);
    }
    return out;
}

async function longNames(page: Page): Promise<void> {
    await page.route('**/admin-api**', async route => {
        try {
            const response = await route.fetch();
            const body = JSON.stringify(fill(JSON.parse(await response.text())));
            await route.fulfill({
                status: response.status(),
                contentType: 'application/json',
                body,
            });
        } catch {
            // The page was closed while the request was in flight.
        }
    });
}

for (const width of PHONE_WIDTHS) {
    test.describe(`dashboard at phone width ${width} px @on:manager-manager @on:manager-general-director @read-only`, () => {
        test.use({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });

        for (const [name, fillNames] of [
            ['with the usual data', false],
            ['with long names and an unbroken label', true],
        ] as const) {
            test(`the page fits the screen and the bottom nav is on it ${name}`, async ({
                page,
            }) => {
                if (fillNames) await longNames(page);
                await page.goto('/');
                await expect(page.getByRole('main')).toBeVisible({ timeout: 20000 });
                const nav = page.locator('.mv-app-mobile-nav');
                await expect(nav).toBeVisible();
                await expect
                    .poll(() =>
                        page.evaluate(
                            () => document.documentElement.scrollWidth - window.innerWidth,
                        ),
                    )
                    .toBeLessThanOrEqual(0);
                const box = await nav.boundingBox();
                const viewport = await page.evaluate(() => ({
                    w: window.innerWidth,
                    h: window.innerHeight,
                }));
                expect(box?.y ?? Infinity).toBeLessThan(viewport.h);
                expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport.h + 1);
                expect(viewport.w).toBe(width);
                await page.unrouteAll({ behavior: 'ignoreErrors' });
            });
        }
    });
}
