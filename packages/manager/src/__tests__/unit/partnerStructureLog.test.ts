import { describe, expect, it } from 'vitest';
import { logActorIds, logDetailLines } from '../../api/partnerStructure';

const NONE = {
    creditLimitFrom: null,
    creditLimitTo: null,
    creditTermDaysFrom: null,
    creditTermDaysTo: null,
    ownerFromAdministratorId: null,
    ownerToAdministratorId: null,
};

describe('partner log details', () => {
    it('gives no line for an old credit row without details', () => {
        expect(logDetailLines({ details: null })).toEqual([]);
        expect(logDetailLines({ details: NONE })).toEqual([]);
    });

    it('gives the old and new limit and term of a credit change', () => {
        const lines = logDetailLines({
            details: {
                ...NONE,
                creditLimitFrom: '100',
                creditLimitTo: '200',
                creditTermDaysFrom: null,
                creditTermDaysTo: 30,
            },
        });
        expect(lines).toEqual([
            { key: 'limit', limit: ['100', '200'] },
            { key: 'term', term: [null, 30] },
        ]);
    });

    it('keeps an empty owner id as the territory owner and collects the people to name', () => {
        const details = { ...NONE, ownerFromAdministratorId: null, ownerToAdministratorId: '7' };
        expect(logDetailLines({ details })[0].owner).toEqual(['', '7']);
        const ids = logActorIds([{ actorAdministratorId: '3', details }] as never);
        expect(ids.sort()).toEqual(['3', '7']);
    });
});
