import { describe, expect, it } from 'vitest';

import {
    isUnmanaged,
    lacksCurrentPartner,
    unmanagedInScope,
    type UnmanagedCandidate,
} from '../../partner-defect-rules';

const partner = (over: Partial<UnmanagedCandidate> = {}): UnmanagedCandidate => ({
    status: 'active',
    retiredIntoPartnerId: null,
    responsibleAdministratorId: null,
    ...over,
});

describe('isUnmanaged', () => {
    it.each([null, '', '   '])('an active live partner with owner %j is unmanaged', owner => {
        expect(isUnmanaged(partner({ responsibleAdministratorId: owner }))).toBe(true);
    });

    it('a partner with an owner is managed', () => {
        expect(isUnmanaged(partner({ responsibleAdministratorId: '7' }))).toBe(false);
    });

    it('an inactive or retired partner is never listed', () => {
        expect(isUnmanaged(partner({ status: 'inactive' }))).toBe(false);
        expect(isUnmanaged(partner({ retiredIntoPartnerId: 3 }))).toBe(false);
    });
});

describe('unmanagedInScope', () => {
    it('the whole-company scope sees every unmanaged partner, linked or not', () => {
        expect(unmanagedInScope({ all: true, administratorIds: [] }, 0)).toBe(true);
    });

    it('a limited scope needs a visible open counterparty', () => {
        const scope = { all: false, administratorIds: ['1', '2'] };
        expect(unmanagedInScope(scope, 1)).toBe(true);
        expect(unmanagedInScope(scope, 0)).toBe(false);
    });

    it('a caller with no administrator sees nothing', () => {
        expect(unmanagedInScope({ all: false, administratorIds: [] }, 5)).toBe(false);
    });
});

describe('lacksCurrentPartner', () => {
    it('no link at all lacks a partner', () => {
        expect(lacksCurrentPartner([])).toBe(true);
    });

    it('an open link to a live partner is a current partner', () => {
        expect(lacksCurrentPartner([{ validTo: null, partnerRetired: false }])).toBe(false);
    });

    it('closed links and links to a retired partner do not count', () => {
        expect(
            lacksCurrentPartner([
                { validTo: '2026-01-01', partnerRetired: false },
                { validTo: null, partnerRetired: true },
            ]),
        ).toBe(true);
    });
});
