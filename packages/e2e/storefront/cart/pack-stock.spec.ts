import { test, expect, type Locator, type Page } from '@playwright/test';
import { clearCart } from '../orders/helpers';
import { favoriteTarget, seedFavorites } from '../favorites/favorites-helpers';
import { cartSaved } from './cart-saved';
import { PACK_STOCK_SKU, setupPackStock } from './pack-stock-helpers';

async function openRow(page: Page): Promise<Locator> {
    await page.addInitScript(() => localStorage.setItem('mivend.locale', 'ru'));
    await page.goto('/catalog');
    await clearCart(page);
    await seedFavorites(page, [await favoriteTarget(page, PACK_STOCK_SKU)]);
    await page.goto('/favorites');
    const row = page.locator('.mv-product-row', { hasText: PACK_STOCK_SKU });
    await expect(row).toBeVisible({ timeout: 20000 });
    return row;
}

test.describe('Packs-only stock (#300)', () => {
    test('fewer base units than one pack shows as on order', async ({ page }) => {
        const setup = setupPackStock(20);
        try {
            const row = await openRow(page);
            await expect(row).toContainText('Под заказ');
        } finally {
            setup.restore();
        }
    });

    test('with one pack in stock the second pack is accepted and marked short of stock', async ({
        page,
    }) => {
        test.setTimeout(90000);
        const setup = setupPackStock(50);
        try {
            const row = await openRow(page);
            const added = cartSaved(page, 'AddToCart');
            await row.getByRole('button', { name: /Добавить/ }).click();
            await added;
            await expect(row.locator('.mv-qty-stepper__val')).toHaveValue('1');
            const adjusted = cartSaved(page, 'AdjustCartLine');
            await row.locator('.mv-qty-stepper__btn:last-child').click();
            await adjusted;
            await expect(row.locator('.mv-qty-stepper__val')).toHaveValue('2');
            await page.goto('/cart');
            await expect(page.locator('[data-test="short-of-stock"]').first()).toBeVisible({
                timeout: 20000,
            });
        } finally {
            await clearCart(page);
            setup.restore();
        }
    });
});
