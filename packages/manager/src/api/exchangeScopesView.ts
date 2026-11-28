import type { StatusBadgeVariant } from '@mivend/ui-kit';
import { exchangeStateVariant } from './exchangeHealthView';

export interface ScopeInput {
    scope: string;
    status: string;
}

export interface DegradedByInput {
    scope: string;
    entity?: string | null;
    status: string;
    reasonCode: string;
}

export interface ScopeBadge {
    scope: string;
    status: string;
    variant: StatusBadgeVariant;
}

export interface DegradedLine {
    scope: string;
    entity: string | null;
    reasonCode: string;
}

const SCOPE_ORDER = ['onec-exchange', 'publication', 'parity', 'database'];

const rank = (scope: string): number => {
    const i = SCOPE_ORDER.indexOf(scope);
    return i === -1 ? SCOPE_ORDER.length : i;
};

// No scopes yields no badges: the caller shows a neutral no-data state, never a fake OK.
export function scopeBadges(scopes: readonly ScopeInput[]): ScopeBadge[] {
    return scopes
        .map((s, index) => ({ s, index }))
        .sort((a, b) => rank(a.s.scope) - rank(b.s.scope) || a.index - b.index)
        .map(({ s }) => ({
            scope: s.scope,
            status: s.status,
            variant: exchangeStateVariant(s.status),
        }));
}

export function degradedLines(entries: readonly DegradedByInput[]): DegradedLine[] {
    const seen = new Set<string>();
    const lines: DegradedLine[] = [];
    for (const e of entries) {
        if (e.status === 'OK') continue;
        const key = `${e.scope}|${e.entity ?? ''}|${e.reasonCode}`;
        if (seen.has(key)) continue;
        seen.add(key);
        lines.push({ scope: e.scope, entity: e.entity ?? null, reasonCode: e.reasonCode });
    }
    return lines.sort((a, b) => rank(a.scope) - rank(b.scope));
}
