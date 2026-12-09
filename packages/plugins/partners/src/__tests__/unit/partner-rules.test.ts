import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { PartnerRefusalError } from '../../partner-errors';
import { canSeePartner, cleanInput, mergeInput, periodsOverlap } from '../../partner-rules';
import { PartnersResolver } from '../../partners.resolver';

const allowed = (method: keyof PartnersResolver): string[] =>
    Reflect.getMetadata(PERMISSIONS_METADATA_KEY, PartnersResolver.prototype[method]);

describe('partner input', () => {
    it('refuses an empty name or an unknown status and defaults the status to active', () => {
        expect(() => cleanInput({ name: '   ' })).toThrow(PartnerRefusalError);
        expect(() => cleanInput({ name: 'A', status: 'x' })).toThrow(PartnerRefusalError);
        expect(cleanInput({ name: ' A ' })).toMatchObject({
            name: 'A',
            status: 'active',
            responsibleAdministratorId: null,
        });
    });
});

describe('partner partial update', () => {
    const current = { status: 'inactive', responsibleAdministratorId: '3' };
    it('keeps omitted fields and clears the owner only on an explicit null', () => {
        expect(mergeInput(current, { name: 'B' })).toEqual({ name: 'B', ...current });
        expect(mergeInput(current, { name: 'B', status: null })).toMatchObject({
            status: 'inactive',
        });
        expect(mergeInput(current, { name: 'B', responsibleAdministratorId: null })).toMatchObject({
            responsibleAdministratorId: null,
        });
    });
});

describe('partner visibility', () => {
    it('shows the owner and the reporting subtree, never a partner without an owner to a manager', () => {
        const scope = { all: false, administratorIds: ['3', '7'] };
        expect(canSeePartner(scope, '7')).toBe(true);
        expect(canSeePartner(scope, '9')).toBe(false);
        expect(canSeePartner(scope, null)).toBe(false);
        expect(canSeePartner({ all: true, administratorIds: [] }, null)).toBe(true);
    });
});

describe('periods', () => {
    const open = { validFrom: '2026-03-01', validTo: null };
    it('overlap while both are open and touch without overlapping at the boundary', () => {
        expect(periodsOverlap(open, { validFrom: '2026-05-01', validTo: null })).toBe(true);
        expect(periodsOverlap({ validFrom: '2026-01-01', validTo: '2026-03-01' }, open)).toBe(
            false,
        );
        expect(periodsOverlap({ validFrom: '2026-01-01', validTo: '2026-03-02' }, open)).toBe(true);
    });
});

describe('partner access', () => {
    it('lets only the editors write and the readers read', () => {
        const edit = [CustomPermission.EditPartners.Permission];
        const read = [CustomPermission.ReadPartners.Permission];
        for (const m of [
            'createPartner',
            'updatePartner',
            'linkPartnerCounterparty',
            'unlinkPartnerCounterparty',
            'partnerResponsibleCandidates',
        ] as const) {
            expect(allowed(m)).toEqual(edit);
        }
        for (const m of ['partners', 'partner', 'partnerCounterparties'] as const) {
            expect(allowed(m)).toEqual(read);
        }
    });
});
