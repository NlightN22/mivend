import { test, expect, type Browser, type Page } from '@playwright/test';
import { randomUUID } from 'crypto';
import { adminGql } from '../../helpers/api';
import { adminTokenFor } from '../../helpers/api-tokens';
import { tokenFromNewMail } from '../../helpers/mailbox';
import { SUPERADMIN } from '../../fixtures/accounts';

// Candidate seeded by seed-erp.mjs; creating an administrator from it links it for good.
const CANDIDATE = {
    erpId: 'e2e-lifecycle-candidate',
    name: 'Lifecycle Candidate',
    // The ERP full name is "last first", so the administrator shows first and last swapped.
    shownAs: 'Candidate Lifecycle',
    email: 'lifecycle.candidate@mivend.dev',
};
const RESET_SUBJECT = 'Forgotten password reset';
const NEW_PASSWORD = 'Lifecycle-Pass-4567!';
// The e2e locale is en, so the login page shows the English text.
const WRONG_LOGIN_MESSAGE = 'Wrong username or password.';

async function superadminGql<T>(query: string, variables?: Record<string, unknown>): Promise<T> {
    const token = await adminTokenFor(SUPERADMIN.identifier, SUPERADMIN.password);
    return (await adminGql<T>(query, variables, token)).data;
}

interface AdministratorRow {
    id: string;
    customFields: { erpId: string | null };
    user: { roles: { code: string }[] };
}

async function administratorByEmail(email: string): Promise<AdministratorRow | undefined> {
    const data = await superadminGql<{ administrators: { items: AdministratorRow[] } }>(
        `query($email: String!) { administrators(options: { filter: { emailAddress: { eq: $email } } }) {
            items { id customFields { erpId } user { roles { code } } } } }`,
        { email },
    );
    return data.administrators.items[0];
}

async function removeAdministrator(email: string): Promise<void> {
    const admin = await administratorByEmail(email);
    if (admin) {
        await superadminGql(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
            id: admin.id,
        });
    }
}

// A fresh signed-out context: the project's storage state belongs to the portal admin.
async function signInAttempt(
    browser: Browser,
    baseURL: string | undefined,
    email: string,
    password: string,
): Promise<Page> {
    const context = await browser.newContext({
        baseURL,
        storageState: { cookies: [], origins: [] },
    });
    const page = await context.newPage();
    await page.goto('/login');
    await page.locator('input').first().fill(email);
    await page.locator('input[type="password"]').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    return page;
}

async function expectSignedIn(page: Page): Promise<void> {
    await page.waitForURL(url => !url.pathname.includes('/login'), { timeout: 15_000 });
    await page.context().close();
}

async function expectRefused(page: Page): Promise<void> {
    await expect(page.locator('.mv-notice--error')).toHaveText(WRONG_LOGIN_MESSAGE);
    expect(page.url()).toContain('/login');
    await page.context().close();
}

test.describe('Administrator lifecycle (#130)', () => {
    test('portal-admin creates an administrator from a pending ERP user, who sets a password from the mailed link (positive) @on:manager-portal-admin', async ({
        page,
        browser,
    }, testInfo) => {
        const baseURL = testInfo.project.use.baseURL;
        try {
            await page.goto('/settings/users?view=pending');
            const row = page.getByRole('row', { name: new RegExp(CANDIDATE.name) });
            await expect(row).toBeVisible({ timeout: 15_000 });

            const token = await tokenFromNewMail(
                CANDIDATE.email,
                RESET_SUBJECT,
                'set-password',
                async () => {
                    await row.getByRole('button', { name: 'Create administrator' }).click();
                    await expect(row).toHaveCount(0, { timeout: 15_000 });
                },
            );

            const created = await administratorByEmail(CANDIDATE.email);
            expect(created?.customFields.erpId).toBe(CANDIDATE.erpId);
            expect(created?.user.roles).toHaveLength(0);

            await page.goto(`/set-password?token=${encodeURIComponent(token)}`);
            await expect(page.getByText(CANDIDATE.shownAs, { exact: true })).toBeVisible();
            await expect(page.getByText(CANDIDATE.email, { exact: true })).toBeVisible();
            await page.getByRole('textbox').first().fill(NEW_PASSWORD);
            await page.getByRole('textbox').last().fill(NEW_PASSWORD);
            await page.getByRole('button', { name: 'Save password' }).click();
            await expect(page.getByText('Password saved')).toBeVisible();

            await expectSignedIn(
                await signInAttempt(browser, baseURL, CANDIDATE.email, NEW_PASSWORD),
            );
        } finally {
            await removeAdministrator(CANDIDATE.email);
        }
    });

    test('a deactivated administrator is refused at sign-in like a wrong password, and can sign in again once reactivated (positive) @on:manager-portal-admin', async ({
        page,
        browser,
    }, testInfo) => {
        const baseURL = testInfo.project.use.baseURL;
        const email = `e2e-lifecycle-${randomUUID().slice(0, 8)}@test.example`;
        const password = 'Initial-Pass-1234!';
        const { createAdministrator } = await superadminGql<{
            createAdministrator: { id: string };
        }>(
            `mutation($input: CreateAdministratorInput!) { createAdministrator(input: $input) { id } }`,
            {
                input: {
                    firstName: 'E2E',
                    lastName: 'Lifecycle',
                    emailAddress: email,
                    password,
                    roleIds: [],
                },
            },
        );
        try {
            await page.setViewportSize({ width: 1800, height: 900 });
            await page.goto('/settings/users');
            await page.getByPlaceholder('Search by email…').fill(email);
            const row = page.getByRole('row', { name: new RegExp(email) });
            await expect(row.getByText('Active', { exact: true })).toBeVisible({ timeout: 15_000 });

            await row.locator('.mv-switch__track').click();
            await page.getByRole('dialog').getByRole('button', { name: 'Deactivate' }).click();
            await expect(row.getByText('Inactive', { exact: true })).toBeVisible({
                timeout: 15_000,
            });

            const wrongPassword = await signInAttempt(browser, baseURL, email, 'Wrong-Pass-9999!');
            await expectRefused(wrongPassword);
            await expectRefused(await signInAttempt(browser, baseURL, email, password));

            await row.locator('.mv-switch__track').click();
            await expect(row.getByText('Active', { exact: true })).toBeVisible({ timeout: 15_000 });
            await expectSignedIn(await signInAttempt(browser, baseURL, email, password));
        } finally {
            await superadminGql(
                `mutation($id: ID!) { setAdministratorActive(administratorId: $id, isActive: true) }`,
                { id: createAdministrator.id },
            );
            await removeAdministrator(email);
        }
    });
});
