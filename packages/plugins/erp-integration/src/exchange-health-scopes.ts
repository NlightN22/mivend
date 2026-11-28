import type { ExchangeState } from './exchange-health';

export interface ExchangeScope {
    scope: string;
    status: ExchangeState;
    channels: string[];
    summary: string | null;
}

export interface ExchangeDegradedBy {
    channel: string;
    scope: string;
    entity: string | null;
    status: ExchangeState;
    reasonCode: string;
    since: string | null;
}

const STATES: readonly string[] = ['OK', 'DEGRADED', 'DOWN'];

const rows = (value: unknown): Record<string, unknown>[] =>
    Array.isArray(value)
        ? value.filter(
              (v): v is Record<string, unknown> =>
                  typeof v === 'object' && v !== null && !Array.isArray(v),
          )
        : [];
const str = (value: unknown): string | null =>
    typeof value === 'string' && value !== '' ? value : null;
// An unrecognised status reads as UNKNOWN, never as OK.
const state = (value: unknown): ExchangeState =>
    typeof value === 'string' && STATES.includes(value) ? (value as ExchangeState) : 'UNKNOWN';

export function parseScopes(raw: unknown): ExchangeScope[] {
    return rows(raw).flatMap(row => {
        const scope = str(row.scope);
        if (!scope) return [];
        return [
            {
                scope,
                status: state(row.status),
                channels: Array.isArray(row.channels)
                    ? row.channels.filter((c): c is string => typeof c === 'string')
                    : [],
                summary: str(row.summary),
            },
        ];
    });
}

export function parseDegradedBy(raw: unknown): ExchangeDegradedBy[] {
    return rows(raw).flatMap(row => {
        const reasonCode = str(row.reasonCode);
        if (!reasonCode) return [];
        return [
            {
                channel: str(row.channel) ?? '',
                scope: str(row.scope) ?? '',
                entity: str(row.entity),
                status: state(row.status),
                reasonCode,
                since: str(row.since),
            },
        ];
    });
}
