export type ExchangeViewState = 'OK' | 'DEGRADED' | 'DOWN' | 'UNKNOWN';

export const UNKNOWN_REASON_TEXT: Record<string, string> = {
    NOT_CONFIGURED: 'The Integration Service address or the ops key is not configured.',
    UNAUTHORIZED: 'The Integration Service rejected the ops key (401/403).',
    TIMEOUT: 'The Integration Service did not answer in time.',
    UNREACHABLE: 'The Integration Service could not be reached.',
    SERVER_ERROR: 'The Integration Service answered with an error.',
    BAD_RESPONSE: 'The Integration Service answered with an unexpected body.',
    NEVER_POLLED: 'The exchange health has not been read yet.',
    STALE: 'The exchange health has not been refreshed for several minutes.',
};

export function unknownReasonText(reason: string | null): string {
    return (reason && UNKNOWN_REASON_TEXT[reason]) || 'The exchange health cannot be read.';
}

export interface ScopeStatus {
    scope: string;
    status: string;
}

// The scopes in the wanted state, plus 'overall' when the overall state is the wanted one and no listed scope is.
export function affectedScopes(
    state: string | null | undefined,
    scopes: readonly ScopeStatus[] | null | undefined,
    wanted: 'DOWN' | 'DEGRADED',
): string[] {
    const named = (scopes ?? []).filter(s => s.status === wanted).map(s => s.scope);
    return named.length === 0 && state === wanted ? ['overall'] : named;
}

export function stateBadgeVariant(
    state: string,
): 'default' | 'secondary' | 'destructive' | 'outline' {
    if (state === 'OK') return 'default';
    if (state === 'DOWN') return 'destructive';
    return 'secondary';
}

export function formatAgeSeconds(seconds: number | null): string {
    if (seconds === null) return '—';
    if (seconds < 60) return `${seconds} s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)} h`;
    return `${Math.round(seconds / 86400)} d`;
}

// Not configured (dev, branch hubs) and not yet polled are expected and stay quiet.
const QUIET_UNKNOWN_REASONS = ['NOT_CONFIGURED', 'NEVER_POLLED'];

export function isExchangeUnreadable(
    state: string | null | undefined,
    reason: string | null | undefined,
): boolean {
    return state === 'UNKNOWN' && !QUIET_UNKNOWN_REASONS.includes(reason ?? '');
}
