import { expect, type Browser, type Page } from '@playwright/test';
import { loginAsManager } from '../helpers/manager-auth';
import { select } from './contour-db';
import { envValue, loadContourEnv } from './contour-env';

const MAX_CANDIDATES = 25;
const ADD_BTN = /^\+\s*Add$|^Add to cart$/;

function quote(value: string): string {
    return `'${value.replace(/'/g, "''")}'`;
}

// Active counterparties of the manager without any portal customer, with an active contract and trading point.
export function actingCandidates(managerUsername: string): string[] {
    return select<{ id: string }>(`SELECT c.id::text FROM counterparty c
        JOIN administrator a ON a.id::text = c."assignedManagerId"
        JOIN "user" u ON u.id = a."userId"
        WHERE u.identifier = ${quote(managerUsername)} AND c."isActive" AND c."erpId" <> ''
        AND NOT EXISTS (SELECT 1 FROM customer cu WHERE cu."customFieldsCounterpartyid" = c.id::text)
        AND EXISTS (SELECT 1 FROM contract k WHERE k."counterpartyId" = c.id::text AND k."isActive")
        AND EXISTS (SELECT 1 FROM trading_point t WHERE t."counterpartyId" = c.id AND t."isActive"
            AND t."customerStatus" = 'active')
        ORDER BY c.id LIMIT ${MAX_CANDIDATES}`).map(r => r.id);
}

export async function openManagerPage(browser: Browser, userAgent: string): Promise<Page> {
    const { manager, managerUrl } = loadContourEnv();
    if (!manager) throw new Error('STAGING_TEST_MANAGER_* are not set in the staging env file');
    const context = await browser.newContext({
        baseURL: managerUrl,
        storageState: undefined,
        userAgent,
    });
    const page = await context.newPage();
    await loginAsManager(page, manager.username, manager.password);
    return page;
}

// Walks the candidates until one card offers the start button; returns its id.
export async function findReadyCounterparty(page: Page, ids: string[]): Promise<string> {
    const start = page.getByRole('button', { name: 'Act as counterparty' });
    for (const id of ids) {
        await page.goto(`/customers/${id}`);
        await expect(page.getByTestId('order-readiness-summary')).toBeVisible({ timeout: 30_000 });
        if (await start.isEnabled().catch(() => false)) return id;
    }
    throw new Error(`none of ${ids.length} candidate counterparties is ready for acting`);
}

export async function startActing(page: Page): Promise<Page> {
    const { storefrontUrl } = loadContourEnv();
    const publicUrl = envValue('STOREFRONT_PUBLIC_URL');
    if (publicUrl) {
        const publicOrigin = new URL(publicUrl).origin;
        // The server builds the acting link from the public address, which this host cannot open.
        await page.context().route(`${publicOrigin}/**`, route =>
            route.fulfill({
                status: 302,
                headers: { location: route.request().url().replace(publicOrigin, storefrontUrl) },
            }),
        );
    }
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Act as counterparty' }).click();
    const store = await popup;
    await store.waitForURL(
        url => url.origin === new URL(storefrontUrl).origin && !url.pathname.startsWith('/acting'),
        { timeout: 30_000 },
    );
    await expect(store).not.toHaveURL(/\/login/);
    return store;
}

export async function addFirstAvailable(store: Page): Promise<void> {
    const { storefrontUrl } = loadContourEnv();
    await store.goto(`${storefrontUrl}/catalog`);
    const buttons = store.getByRole('button', { name: ADD_BTN });
    await expect(buttons.first()).toBeVisible({ timeout: 30_000 });
    const refused: string[] = [];
    for (let i = 0; i < Math.min(await buttons.count(), 8); i++) {
        const added = store.waitForResponse(
            r =>
                r.url().includes('/shop-api') &&
                (r.request().postData() ?? '').includes('addItemToOrder'),
        );
        await buttons.nth(i).click();
        const body = (await (await added).json()) as {
            data: { addItemToOrder: { __typename: string; message?: string } };
        };
        if (body.data.addItemToOrder.__typename === 'Order') return;
        refused.push(JSON.stringify(body.data.addItemToOrder));
    }
    throw new Error(`no product could be added for the acted counterparty: ${refused.join('; ')}`);
}

export async function placeActedOrder(store: Page): Promise<string> {
    const { storefrontUrl } = loadContourEnv();
    await store.goto(`${storefrontUrl}/checkout`);
    const place = store.getByRole('button', {
        name: /^(Place order|Place order & get proforma invoice)$/,
    });
    await expect(place).toBeEnabled({ timeout: 30_000 });
    await place.click();
    await expect(store).toHaveURL(/\/order-created\?code=/, { timeout: 60_000 });
    return new URL(store.url()).searchParams.get('code') as string;
}

export async function endActing(store: Page): Promise<void> {
    if (store.isClosed()) return;
    await store
        .getByRole('button', { name: /Account/ })
        .first()
        .click();
    await store.getByText('Sign out', { exact: true }).first().click();
}
