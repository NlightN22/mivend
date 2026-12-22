import { createHash } from 'node:crypto';

export const EXCHANGE_STUCK_KIND = 'exchange.stuck-row';
export const EXCHANGE_HEALTH_PATH = '/settings/integration-health';
export const MAX_ERROR_LENGTH = 1000;
export const MAX_KEY_LENGTH = 128;

export type ExchangeSubjectType = 'outbox' | 'inbox';

export interface ExchangeStuckFact {
    subjectType: ExchangeSubjectType;
    name: string;
    stuckCount: number;
    maxRetryCount: number;
    oldestAgeMinutes: number;
    lastError: string | null;
    changeKey?: number;
}

export const subjectIdOf = (type: ExchangeSubjectType, name: string): string => `${type}:${name}`;

export function parseSubjectId(id: string): { subjectType: ExchangeSubjectType; name: string } {
    const at = id.indexOf(':');
    return { subjectType: id.slice(0, at) as ExchangeSubjectType, name: id.slice(at + 1) };
}

export const episodeKeyOf = (subjectId: string, isoDay: string): string =>
    `${subjectId}:${isoDay}`.slice(0, MAX_KEY_LENGTH);

// The text goes to another service as is: no links, addresses, secrets or long numbers may leave.
export function sanitizeStuckError(text: string | null | undefined): string {
    return (text ?? '')
        .replace(/https?:\/\/\S+/gi, '[url]')
        .replace(/\(([^()]*)\)=\([^()]*\)/g, '($1)=(…)')
        .replace(/[^\s@()<>,;'"]+@[^\s@()<>,;'"]+/g, '[email]')
        .replace(/\bBearer\s+\S+/gi, 'Bearer [secret]')
        .replace(
            /\b(password|passwd|pwd|secret|token|api[-_]?key|authorization)(\s*[=:]\s*)\S+/gi,
            '$1$2[secret]',
        )
        .replace(/(?<![A-Za-z0-9_+/=-])[A-Za-z0-9_+/=-]{32,}/g, '[secret]')
        .replace(/\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b/g, '[address]')
        .replace(/\b(ENOTFOUND|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN)\s+[\w.-]+(:\d+)?/g, '$1 [address]')
        .replace(/\b[a-z0-9-]+(\.[a-z0-9-]+)+:\d+\b/gi, '[address]')
        .replace(/\d{6,}/g, '[number]')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_ERROR_LENGTH);
}

// Count and last error decide an update; retries and age grow all the time and are only refreshed with it.
export const factHash = (fact: ExchangeStuckFact): string =>
    createHash('sha256')
        .update(`${fact.changeKey ?? fact.stuckCount}\n${sanitizeStuckError(fact.lastError)}`)
        .digest('hex');

export const EMPTY_HASH = createHash('sha256').update('').digest('hex');

export function buildStuckBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
    fact: ExchangeStuckFact;
    episodeStartedAt: Date;
    documentUrl?: string;
}): Record<string, unknown> {
    const { fact } = input;
    return {
        source: input.sourceId,
        kind: EXCHANGE_STUCK_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        ...(input.documentUrl && { documentUrl: input.documentUrl }),
        exchangeStuckRow: {
            subjectType: fact.subjectType,
            name: fact.name.slice(0, 200),
            stuckCount: Math.max(1, Math.trunc(fact.stuckCount)),
            maxRetryCount: Math.max(0, Math.trunc(fact.maxRetryCount)),
            oldestAgeMinutes: Math.max(0, Math.trunc(fact.oldestAgeMinutes)),
            lastError: sanitizeStuckError(fact.lastError),
            episodeStartedAt: input.episodeStartedAt.toISOString(),
        },
    };
}

export function buildStuckCloseBody(input: {
    sourceId: string;
    businessKey: string;
    revision: number;
}): Record<string, unknown> {
    return {
        source: input.sourceId,
        kind: EXCHANGE_STUCK_KIND,
        businessKey: input.businessKey,
        revision: input.revision,
        closed: true,
    };
}
