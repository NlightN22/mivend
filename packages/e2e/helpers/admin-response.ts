import { expect, type Page } from '@playwright/test';

// Call before the navigation that triggers `operation`; the returned check fails on an API error of the page's read.
export function expectAdminRead(page: Page, operation: string): () => Promise<void> {
    const answered = page.waitForResponse(
        r => r.url().includes('/admin-api') && (r.request().postData() ?? '').includes(operation),
        { timeout: 60_000 },
    );
    return async () => {
        const body = await (await answered).text();
        expect((JSON.parse(body) as { errors?: unknown }).errors, body).toBeUndefined();
    };
}
