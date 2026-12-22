// Shared by screenshot scripts in MOCK_ONLY mode: the browser talks to mocked admin/shop APIs, nothing else answers.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const MOCK_ONLY = process.env.MOCK_ONLY === '1';

// In stack mode the guard stays; in mock-only mode both URLs only have to be local.
export function assertTarget(env = process.env) {
    const local = u => ['localhost', '127.0.0.1'].includes(new URL(u).hostname);
    if (MOCK_ONLY) {
        if (!local(env.MANAGER_URL ?? '') || !local(env.STOREFRONT_URL ?? ''))
            throw new Error('refused: mock-only needs local URLs');
        return;
    }
    if (
        !(env.E2E_DB_NAME ?? '').startsWith('mivend_e2e_') ||
        new URL(env.MANAGER_URL ?? '').port !== '5194'
    )
        throw new Error('refused: not the e2e stack');
}

// Every right the tree's Admin API defines; a script may pass a subset to show a restricted role.
export function allPermissions(repo) {
    const sdl = readFileSync(join(repo, 'packages/manager/schema/admin-api.graphql'), 'utf8');
    const body = /enum Permission \{([\s\S]*?)\n\}/.exec(sdl)?.[1] ?? '';
    return [...body.replace(/"""[\s\S]*?"""/g, '').matchAll(/^\s*([A-Za-z0-9_]+)\s*$/gm)].map(
        m => m[1],
    );
}

export function administrator(permissions, over = {}) {
    return {
        id: '1',
        firstName: 'Shot',
        lastName: 'Director',
        emailAddress: 'director@shots.test',
        customFields: { departmentId: null, branchId: null },
        user: {
            identifier: 'director@shots.test',
            customFields: { passwordChangeRequired: false },
            roles: [{ code: 'shot-role', description: 'Shot role', permissions }],
        },
        ...over,
    };
}

const opOf = body => /(?:query|mutation)\s+(\w+)/.exec(body.query ?? '')?.[1];
const json = (route, payload) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(payload) });

// handlers: { OperationName: data | (variables, body) => data }; an operation nobody mocked answers with a GraphQL error and is listed in `unmocked`.
export async function installMockApi(page, { handlers = {}, permissions, unmocked = new Set() }) {
    const all = {
        ActiveAdministrator: { activeAdministrator: administrator(permissions) },
        ...handlers,
    };
    await page.route(/\/(admin|shop)-api(\?.*)?$/, async route => {
        let body;
        try {
            body = JSON.parse(route.request().postData() ?? '{}');
        } catch {
            return json(route, { errors: [{ message: 'mock-only: unreadable body' }] });
        }
        const batch = Array.isArray(body) ? body : [body];
        const answers = await Promise.all(
            batch.map(async b => {
                const op = opOf(b);
                const h = all[op];
                if (h === undefined) {
                    unmocked.add(op);
                    return { errors: [{ message: `mock-only: ${op} is not mocked` }], data: null };
                }
                return { data: typeof h === 'function' ? await h(b.variables ?? {}, b) : h };
            }),
        );
        return json(route, Array.isArray(body) ? answers : answers[0]);
    });
    return unmocked;
}
