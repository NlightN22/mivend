import { test, expect, type Page } from '@playwright/test';
import { finishOrdersPlacedInEachTest } from '../order-cleanup';
import { cartSaved } from './cart-saved';

finishOrdersPlacedInEachTest();

const ADD_BTN = /^\+\s*Add$|^Add to cart$/;

async function clearCart(page: Page): Promise<void> {
    await page.request.post(`${process.env.STOREFRONT_URL ?? 'http://localhost:5173'}/shop-api`, {
        data: { query: 'mutation { removeAllOrderLines { __typename } }' },
        headers: { 'Content-Type': 'application/json' },
    });
}

async function ensureItemInCart(page: Page): Promise<void> {
    await page.goto('/catalog');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('.mv-product-row, .mv-product-card').first()).toBeVisible({
        timeout: 10000,
    });
    const addBtn = page.getByRole('button', { name: ADD_BTN }).first();
    const visible = await addBtn.isVisible().catch(() => false);
    if (!visible) {
        await clearCart(page);
        await page.reload();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('.mv-product-row, .mv-product-card').first()).toBeVisible({
            timeout: 10000,
        });
    }
    const saved = cartSaved(page, 'AddToCart');
    await page.getByRole('button', { name: ADD_BTN }).first().click();
    await saved;
}

test.describe('Checkout', () => {
    test.beforeEach(async ({ page }) => {
        await ensureItemInCart(page);
    });

    test('checkout page loads and shows cart items', async ({ page }) => {
        await page.goto('/checkout');
        await page.waitForLoadState('networkidle');

        await expect(page).not.toHaveURL('/login');
        await expect(page).not.toHaveURL('/cart');
        await expect(page.locator('.checkout-page, main').first()).toBeVisible();
    });

    test('checkout page has order submit button', async ({ page }) => {
        await page.goto('/checkout');

        await expect(page.getByRole('button', { name: /^(Place order|Pay .*→)/ })).toBeVisible({
            timeout: 10000,
        });
    });
});
