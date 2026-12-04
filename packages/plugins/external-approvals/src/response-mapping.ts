export type ApprovalsOutcome =
    | { kind: 'accepted'; approvalId: string | null }
    | { kind: 'not-required'; approvalId: string | null }
    | { kind: 'terminal'; httpStatus: number; error: string }
    | { kind: 'retry'; httpStatus: number | null; error: string };

const RETRYABLE_CLIENT_STATUSES = new Set([401, 408, 425, 429]);

export const isRetryableStatus = (status: number): boolean =>
    status >= 500 || RETRYABLE_CLIENT_STATUSES.has(status);

// The service answered the body itself (a 4xx that is not an auth or rate problem): resending the same body cannot help.
export const isRejectedBodyStatus = (status: number | null): boolean =>
    status !== null && status >= 400 && status < 500 && !isRetryableStatus(status);

export function describeBody(body: unknown): string {
    if (body && typeof body === 'object') {
        const { message, error, detail } = body as Record<string, unknown>;
        const text = [message, error, detail].find(v => typeof v === 'string');
        if (typeof text === 'string') return text.slice(0, 500);
    }
    return '';
}

export function mapResponse(status: number, body: unknown): ApprovalsOutcome {
    if (status === 200 || status === 201) {
        const json = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
        const approvalId = typeof json.approvalId === 'string' ? json.approvalId : null;
        if (json.state === 'not-required') return { kind: 'not-required', approvalId };
        // An automatic approval may already read as approved; its result event still follows and is what applies it.
        if ((json.state === 'in-progress' || json.auto === true) && approvalId) {
            return { kind: 'accepted', approvalId };
        }
        // A replay may carry no body: the earlier request was accepted, its id arrives with the result.
        if (status === 200 && json.state === undefined) return { kind: 'accepted', approvalId };
        return { kind: 'terminal', httpStatus: status, error: 'unexpected success response' };
    }
    const error = status === 401 ? 'HTTP 401' : `HTTP ${status} ${describeBody(body)}`.trim();
    if (isRetryableStatus(status)) {
        return { kind: 'retry', httpStatus: status, error };
    }
    return { kind: 'terminal', httpStatus: status, error };
}
