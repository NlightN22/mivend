import type { OidcPluginOptions } from '@mivend/plugin-oidc-sign-in';

type Env = Record<string, string | undefined>;

const KEYS = [
    ['OIDC_ISSUER_URL', 'issuer'],
    ['OIDC_CLIENT_ID', 'clientId'],
    ['OIDC_CLIENT_SECRET', 'clientSecret'],
    ['OIDC_REDIRECT_URI', 'redirectUri'],
] as const;

// All four unset disables the feature; a partial set fails boot rather than half-enabling sign-in.
// An unset redirect URI follows MANAGER_PUBLIC_URL.
export function oidcOptionsFromEnv(env: Env): OidcPluginOptions | null {
    const values = KEYS.map(([name]) => (env[name] ?? '').trim());
    if (values.every(value => value === '')) return null;
    const portal = (env.MANAGER_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
    if (values[3] === '' && portal !== '') values[3] = `${portal}/oidc/callback`;
    const missing = KEYS.filter((_, index) => values[index] === '').map(([name]) => name);
    if (missing.length > 0) throw new Error(`OIDC sign-in needs ${missing.join(', ')}`);
    const [issuer, clientId, clientSecret, redirectUri] = values;
    const workApiBaseUrl = (env.WORK_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
    const workSource = (env.EXTERNAL_APPROVALS_SOURCE_ID ?? '').trim() || 'mivend';
    const hubBaseUrl = (env.EXTERNAL_APPROVALS_BASE_URL ?? '').trim();
    return {
        issuer,
        clientId,
        clientSecret,
        redirectUri,
        ...(workApiBaseUrl !== ''
            ? { workApiBaseUrl, workSource, ...(hubBaseUrl !== '' ? { hubBaseUrl } : {}) }
            : {}),
    };
}
