import { defineConfig, devices, type PlaywrightTestOptions, type Project } from '@playwright/test';
import { E2E_USER_AGENT_MARK } from './helpers/user-agent';
import { roleProjectGrep } from './helpers/role-projects';
import { AUTH_DIR_NAME } from './helpers/auth-dir';

function markSessions(
    projects: Project<PlaywrightTestOptions>[],
): Project<PlaywrightTestOptions>[] {
    return projects.map(p => ({
        ...p,
        use: { ...p.use, userAgent: `${p.use?.userAgent ?? ''} ${E2E_USER_AGENT_MARK}` },
    }));
}

// manager/resilience freezes the stack server for minutes; only make e2e-resilience runs it.
const MANAGER_IGNORE = process.env.E2E_RESILIENCE
    ? ['**/auth/**']
    : ['**/auth/**', '**/resilience/**'];

export default defineConfig({
    testDir: '.',
    globalSetup: './global-setup.ts',
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    workers: 1,
    reporter: [
        ['html', { open: 'never' }],
        ['line'],
        ['./skip-guard-reporter.ts'],
        ['./timing-reporter.ts'],
        ...(process.env.PLAYWRIGHT_JSON_OUTPUT_NAME ? [['json'] as ['json']] : []),
    ],
    expect: { timeout: 15_000 },
    use: {
        actionTimeout: 30_000,
        navigationTimeout: 60_000,
        locale: 'en-GB',
        trace: 'on-first-retry',
        screenshot: 'only-on-failure',
        video: 'on-first-retry',
    },
    projects: markSessions([
        {
            name: 'storefront-noauth',
            testDir: './storefront/auth',
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.STOREFRONT_URL ?? 'http://localhost:5173',
            },
        },
        {
            name: 'storefront',
            testDir: './storefront',
            testIgnore: ['**/auth/**', '**/cart-totals/**'],
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.STOREFRONT_URL ?? 'http://localhost:5173',
                storageState: `${AUTH_DIR_NAME}/storefront-user.json`,
            },
        },
        {
            name: 'storefront-cart-totals',
            testDir: './storefront/cart-totals',
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.STOREFRONT_URL ?? 'http://localhost:5173',
                storageState: `${AUTH_DIR_NAME}/storefront-user.json`,
            },
        },
        {
            name: 'visibility-storefront',
            testDir: './visibility/storefront',
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.STOREFRONT_URL ?? 'http://localhost:5173',
            },
        },
        {
            name: 'visibility-manager',
            testDir: './visibility/manager',
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
            },
        },
        {
            name: 'manager-noauth',
            testDir: './manager/auth',
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
            },
        },
        {
            name: 'manager-operator',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-operator'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-operator.json`,
            },
        },
        {
            name: 'manager-manager',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-manager'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-manager.json`,
            },
        },
        {
            name: 'manager-department-head',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-department-head'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-departmentHead.json`,
            },
        },
        {
            name: 'manager-portal-admin',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-portal-admin'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-portalAdmin.json`,
            },
        },
        {
            name: 'manager-general-director',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-general-director'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-generalDirector.json`,
            },
        },
        {
            name: 'manager-superadmin',
            testDir: './manager',
            testMatch: ['**/*.spec.ts'],
            testIgnore: MANAGER_IGNORE,
            grep: roleProjectGrep('manager-superadmin'),
            use: {
                ...devices['Desktop Chrome'],
                baseURL: process.env.MANAGER_URL ?? 'http://localhost:5174',
                storageState: `${AUTH_DIR_NAME}/manager-superadmin.json`,
            },
        },
    ]),
});
