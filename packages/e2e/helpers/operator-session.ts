import * as fs from 'fs';
import * as path from 'path';
import { AUTH_DIR_NAME } from './auth-dir';
import { E2E_API_USER_AGENT } from './user-agent';

const SERVER_URL = process.env.SERVER_URL ?? 'http://localhost:3000';
const OPERATOR = { username: 'ivan.operator@mivend.dev', password: 'Password123!' };
const OPERATOR_AUTH_FILE = path.join(__dirname, '..', AUTH_DIR_NAME, 'manager-operator.json');

export async function loginViaApi(): Promise<string> {
    const res = await fetch(`${SERVER_URL}/admin-api`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': E2E_API_USER_AGENT },
        body: JSON.stringify({
            query: `mutation($u: String!, $p: String!) {
                login(username: $u, password: $p) { __typename ... on CurrentUser { id } }
            }`,
            variables: { u: OPERATOR.username, p: OPERATOR.password },
        }),
    });
    // Vendure's session is signed with two Set-Cookie headers (session + session.sig);
    // headers.get('set-cookie') returns only the first, so use getSetCookie() to get both.
    const cookies = res.headers
        .getSetCookie()
        .map(c => c.split(';')[0])
        .filter(c => c.startsWith('session'))
        .join('; ');
    if (!cookies.includes('session=')) throw new Error('login did not return a session cookie');
    return cookies;
}

// endAllSessions also kills the session in shared .auth/manager-operator.json;
// re-login and overwrite that file so later specs in the run keep a live session.
export async function restoreOperatorAuthFile(): Promise<void> {
    const cookies = await loginViaApi();
    const [sessionValue, sigValue] = cookies.split('; ').map(c => c.split('=').slice(1).join('='));
    const authFile = JSON.parse(fs.readFileSync(OPERATOR_AUTH_FILE, 'utf-8')) as {
        cookies: { name: string; value: string }[];
    };
    for (const c of authFile.cookies) {
        if (c.name === 'session') c.value = sessionValue;
        if (c.name === 'session.sig') c.value = sigValue;
    }
    fs.writeFileSync(OPERATOR_AUTH_FILE, JSON.stringify(authFile, null, 2));
}
