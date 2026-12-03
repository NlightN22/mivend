import { describe, expect, it } from 'vitest';

import {
    assertCanClose,
    assertCanDelete,
    normalizeTerritoryName,
    type TerritoryHistory,
} from '../../territory-lifecycle-rules';

const free = { openMembers: 0, openRules: 0, pendingTransfers: 0 };
const unused: TerritoryHistory = {
    members: 0,
    rules: 0,
    ranges: 0,
    pairs: 0,
    transfers: 0,
    violations: 0,
    plans: 0,
};

describe('territory name', () => {
    it('trims and refuses an empty or too long name', () => {
        expect(normalizeTerritoryName('  Region A ')).toBe('Region A');
        expect(() => normalizeTerritoryName('   ')).toThrow(/required/);
        expect(() => normalizeTerritoryName('x'.repeat(201))).toThrow(/at most 200/);
    });
});

describe('closing a territory', () => {
    it('closes an active territory nothing runs under', () => {
        expect(() => assertCanClose('active', free)).not.toThrow();
    });

    it('refuses a closed one, open customers, range rules and transfers in progress', () => {
        expect(() => assertCanClose('inactive', free)).toThrow(/already closed/);
        expect(() => assertCanClose('active', { ...free, openMembers: 3 })).toThrow(/3 customers/);
        expect(() => assertCanClose('active', { ...free, openRules: 1 })).toThrow(/range/);
        expect(() => assertCanClose('active', { ...free, pendingTransfers: 2 })).toThrow(
            /2 transfer/,
        );
    });
});

describe('deleting a territory', () => {
    it('deletes one nothing was ever recorded under', () => {
        expect(() => assertCanDelete(unused)).not.toThrow();
    });

    it('names what the territory was used for and points to closing', () => {
        expect(() => assertCanDelete({ ...unused, members: 1, plans: 2 })).toThrow(
            /members, plans.*close it/,
        );
    });
});
