import type { Page, Response } from '@playwright/test';

// The stepper is optimistic: leaving the page before the server answers drops the mutation.
export function cartSaved(page: Page, mutation: 'AddToCart' | 'AdjustCartLine'): Promise<Response> {
    return page.waitForResponse(
        r => r.url().includes('/shop-api') && !!r.request().postData()?.includes(mutation),
    );
}
