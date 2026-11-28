import { describe, expect, it } from 'vitest';
import { degradedLines, scopeBadges } from '../../api/exchangeScopesView';

describe('scopeBadges', () => {
    it('orders known scopes first and maps statuses to variants', () => {
        const badges = scopeBadges([
            { scope: 'parity', status: 'DEGRADED' },
            { scope: 'future', status: 'OK' },
            { scope: 'onec-exchange', status: 'DOWN' },
        ]);
        expect(badges.map(b => b.scope)).toEqual(['onec-exchange', 'parity', 'future']);
        expect(badges.map(b => b.variant)).toEqual(['danger', 'warning', 'success']);
    });

    it('returns no badges without scopes so the caller shows no data, not OK', () => {
        expect(scopeBadges([])).toEqual([]);
    });

    it('does not show an unknown status as success', () => {
        expect(scopeBadges([{ scope: 'database', status: 'UNKNOWN' }])[0].variant).toBe('warning');
    });
});

describe('degradedLines', () => {
    it('skips OK entries, dedupes and keeps the entity', () => {
        const lines = degradedLines([
            { scope: 'publication', entity: 'contract', status: 'DEGRADED', reasonCode: 'a' },
            { scope: 'publication', entity: 'contract', status: 'DEGRADED', reasonCode: 'a' },
            { scope: 'parity', status: 'DEGRADED', reasonCode: 'parity-stale' },
            { scope: 'database', status: 'OK', reasonCode: 'x' },
        ]);
        expect(lines).toEqual([
            { scope: 'publication', entity: 'contract', reasonCode: 'a' },
            { scope: 'parity', entity: null, reasonCode: 'parity-stale' },
        ]);
    });
});
