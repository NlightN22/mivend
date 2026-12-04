import { signInHeaders, signInUrl } from '@mivend/ui-kit/src/composables/signIn/signInRequest';

import { i18n } from '../i18n';

const ADMIN_API_URL = '/admin-api';
const QUERY_TOO_LARGE_CODE = 'QUERY_TOO_LARGE';

// GraphQL error from the server; `code` comes from the error extensions.
export class AdminApiError extends Error {
    readonly code?: string;
    readonly extensions?: Record<string, unknown>;

    constructor(message: string, extensions?: Record<string, unknown>) {
        super(message);
        this.extensions = extensions;
        this.code = typeof extensions?.code === 'string' ? extensions.code : undefined;
    }
}

function queryTooLargeMessage(requestId: string | null | undefined): string {
    const text = i18n.global.t('common.queryTooLarge');
    return requestId ? `${text} (${i18n.global.t('common.requestId')}: ${requestId})` : text;
}

// Portal auth is cookie-based, but Vendure echoes the bearer token in this header; the WS transport
// has no cookie jar (graphql-ws uses connectionParams), so it reuses this token.
const AUTH_TOKEN_HEADER = 'vendure-auth-token';
let capturedAuthToken: string | null = null;

export function getCapturedAuthToken(): string | null {
    return capturedAuthToken;
}

// Thrown only when the request never reached the server (fetch() TypeError), not on HTTP errors.
// Lets the auth store skip logout on transient blips such as a dev server restart.
export class ApiNetworkError extends Error {}

const RETRY_ATTEMPTS = 3;
const RETRY_BASE_DELAY_MS = 600;

// Without an explicit abort, a hung connection (no reset, no response) waits for the browser's
// default TCP timeout (tens of seconds) before the retry loop can kick in.
const REQUEST_TIMEOUT_MS = 5000;

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Retry only when fetch() itself throws (including our timeout abort), never on any HTTP response.
// An error response proves the server was reachable, so retrying would be pointless.
async function fetchWithRetry(
    url: string,
    init: RequestInit,
    callerSignal?: AbortSignal,
    single?: { timeoutMs: number },
): Promise<Response> {
    const attempts = single ? 0 : RETRY_ATTEMPTS;
    let lastError: unknown;
    for (let attempt = 0; attempt <= attempts; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(
            () => controller.abort(),
            single?.timeoutMs ?? REQUEST_TIMEOUT_MS,
        );
        const abort = (): void => controller.abort();
        callerSignal?.addEventListener('abort', abort, { once: true });
        if (callerSignal?.aborted) abort();
        try {
            return await fetch(url, { ...init, signal: controller.signal });
        } catch (err) {
            // A caller-side abort is final, never retried.
            if (callerSignal?.aborted) throw err;
            lastError = err;
            if (attempt < attempts) {
                await sleep(RETRY_BASE_DELAY_MS * 2 ** attempt);
            }
        } finally {
            clearTimeout(timeoutId);
            callerSignal?.removeEventListener('abort', abort);
        }
    }
    throw new ApiNetworkError(lastError instanceof Error ? lastError.message : 'Network error');
}

// Generated docs are plain strings (codegen documentMode: 'string') with phantom result types,
// so raw query strings and generated documents both fit the same parameter type.
interface TypedDocumentLike<TResult, TVariables> {
    toString(): string;
    __apiType?: (variables: TVariables) => TResult;
}

// Defaults to a loose record, not undefined, so callers that pass only TResult still type-check.
// Migrated call sites passing a TypedDocumentLike get TVariables inferred instead.
export async function adminApi<
    TResult = unknown,
    TVariables extends Record<string, unknown> | undefined = Record<string, unknown> | undefined,
>(
    document: TypedDocumentLike<TResult, TVariables> | string,
    variables?: TVariables,
    // `single`: a long write that must not be aborted early or sent twice.
    options?: { signal?: AbortSignal; single?: { timeoutMs: number } },
): Promise<TResult> {
    const query = typeof document === 'string' ? document : document.toString();
    const response = await fetchWithRetry(
        signInUrl(ADMIN_API_URL, query),
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...signInHeaders(query) },
            credentials: 'include',
            body: JSON.stringify({ query, variables }),
        },
        options?.signal,
        options?.single,
    );

    const authToken = response.headers?.get(AUTH_TOKEN_HEADER);
    if (authToken) {
        capturedAuthToken = authToken;
    }

    if (!response.ok) {
        throw new Error(`Admin API error: ${response.status}`);
    }

    const json = (await response.json()) as {
        data?: TResult;
        errors?: { message: string; extensions?: Record<string, unknown> }[];
    };

    if (json.errors?.length) {
        const tooLarge = json.errors.find(e => e.extensions?.code === QUERY_TOO_LARGE_CODE);
        if (tooLarge) {
            const requestId = response.headers?.get('x-request-id');
            throw new AdminApiError(queryTooLargeMessage(requestId), tooLarge.extensions);
        }
        throw new AdminApiError(
            json.errors.map(e => e.message).join('; '),
            json.errors[0].extensions,
        );
    }

    return json.data as TResult;
}
