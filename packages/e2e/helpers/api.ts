import { createGateway } from '../../../infrastructure/scripts/lib/seed-gateway.mjs';
import { E2E_API_USER_AGENT } from './user-agent';

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:3000';
interface RunStatus {
    runId: string;
    status: 'done';
    errors: Array<{ index: number; message: string }>;
}

// Legacy-shaped batches go through the seed gateway: ERP messages in the stack's inbox, the Admin API, local SQL.
const gateway = createGateway({
    baseUrl: SERVER_URL,
    adminUser: process.env.SUPERADMIN_USERNAME ?? 'superadmin',
    adminPass: process.env.SUPERADMIN_PASSWORD ?? 'superadmin',
});

export async function postBatch(exchangeId: string, records: unknown[]): Promise<RunStatus> {
    await gateway.postBatch(exchangeId, records as { type: string; data: unknown }[]);
    return { runId: exchangeId, status: 'done', errors: [] };
}

export async function waitForRun(exchangeId: string): Promise<RunStatus> {
    return { runId: exchangeId, status: 'done', errors: [] };
}

export async function adminGql<T>(
    query: string,
    variables?: Record<string, unknown>,
    token?: string,
): Promise<{ data: T; token?: string }> {
    const res = await fetch(`${SERVER_URL}/admin-api`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'User-Agent': E2E_API_USER_AGENT,
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    const json = (await res.json()) as { data: T; errors?: Array<{ message: string }> };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    const responseToken = res.headers.get('vendure-auth-token') ?? undefined;
    return { data: json.data, token: responseToken };
}

export async function shopGql<T>(
    query: string,
    variables?: Record<string, unknown>,
    cookie?: string,
): Promise<T> {
    const res = await fetch(`${SERVER_URL}/shop-api`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'User-Agent': E2E_API_USER_AGENT,
            ...(cookie ? { Cookie: cookie } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    const json = (await res.json()) as { data: T; errors?: Array<{ message: string }> };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data;
}

export async function shopLoginCookie(username: string, password: string): Promise<string> {
    const res = await fetch(`${SERVER_URL}/shop-api`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': E2E_API_USER_AGENT },
        body: JSON.stringify({
            query: `mutation($u: String!, $p: String!) { login(username: $u, password: $p) { __typename } }`,
            variables: { u: username, p: password },
        }),
    });
    const json = (await res.json()) as { data?: { login: { __typename: string } } };
    if (json.data?.login.__typename !== 'CurrentUser')
        throw new Error(`Shop login failed for ${username}`);
    return res.headers
        .getSetCookie()
        .map(c => c.split(';')[0])
        .join('; ');
}

export async function actingShopGql<T>(
    query: string,
    variables?: Record<string, unknown>,
    actingToken?: string,
): Promise<T> {
    const res = await fetch(`${SERVER_URL}/shop-api`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'User-Agent': E2E_API_USER_AGENT,
            'x-acting-session': '1',
            ...(actingToken ? { Authorization: `Bearer ${actingToken}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    const json = (await res.json()) as { data: T; errors?: Array<{ message: string }> };
    if (json.errors?.length) throw new Error(json.errors[0].message);
    return json.data;
}
