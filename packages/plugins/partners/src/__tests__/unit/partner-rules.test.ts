import { PERMISSIONS_METADATA_KEY } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { describe, expect, it } from 'vitest';

import { PartnerRefusalError } from '../../partner-errors';
import {
    assertManualCreate,
    CREATE_SITES_MAX,
    assertMergeAllowed,
    assertMoveAllowed,
    canSeePartner,
    cleanInput,
    cleanReason,
    mergeInput,
    periodsOverlap,
    planSplit,
    uniqueChosen,
} from '../../partner-rules';
import { PartnerStructureResolver } from '../../partner-structure.resolver';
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

describe('structure rules', () => {
    const code = (fn: () => unknown): string | undefined =>
        (() => {
            try {
                fn();
            } catch (error) {
                return (error as PartnerRefusalError).extensions.code as string;
            }
        })();

    it('requires a reason and trims it', () => {
        expect(cleanReason('  merged by center ')).toBe('merged by center');
        expect(code(() => cleanReason('   '))).toBe('PARTNER_REASON_REQUIRED');
        expect(code(() => cleanReason(undefined))).toBe('PARTNER_REASON_REQUIRED');
    });

    it('refuses a move that empties the source, targets itself or touches a retired partner', () => {
        const ok = { sourceId: 1, targetId: 2, sourceOpenCount: 2, retired: false };
        expect(() => assertMoveAllowed(ok)).not.toThrow();
        expect(code(() => assertMoveAllowed({ ...ok, sourceOpenCount: 1 }))).toBe(
            'PARTNER_LAST_COUNTERPARTY',
        );
        expect(code(() => assertMoveAllowed({ ...ok, targetId: 1 }))).toBe('PARTNER_SAME_PARTNER');
        expect(code(() => assertMoveAllowed({ ...ok, retired: true }))).toBe('PARTNER_RETIRED');
    });

    it('plans a split that keeps one counterparty and refuses unlinked or empty choices', () => {
        expect(planSplit([1, 1, 2], 2, 3)).toEqual([1, 2]);
        expect(code(() => planSplit([], 0, 3))).toBe('PARTNER_COUNTERPARTIES_REQUIRED');
        expect(code(() => planSplit([1, 2], 1, 3))).toBe('PARTNER_COUNTERPARTY_NOT_LINKED');
        expect(code(() => planSplit([1, 2, 3], 3, 3))).toBe('PARTNER_LAST_COUNTERPARTY');
        expect(code(() => uniqueChosen(Array.from({ length: 1001 }, (_, i) => i)))).toBe(
            'PARTNER_TOO_LARGE',
        );
    });

    it('refuses merging a partner into itself or a retired one', () => {
        expect(() =>
            assertMergeAllowed({ sourceId: 1, targetId: 2, retiredIds: [] }),
        ).not.toThrow();
        expect(code(() => assertMergeAllowed({ sourceId: 1, targetId: 1, retiredIds: [] }))).toBe(
            'PARTNER_SAME_PARTNER',
        );
        expect(code(() => assertMergeAllowed({ sourceId: 1, targetId: 2, retiredIds: [2] }))).toBe(
            'PARTNER_RETIRED',
        );
    });
});

describe('structure permissions', () => {
    it('every structure operation needs ManagePartnerStructure, not EditPartners', () => {
        const manage = CustomPermission.ManagePartnerStructure.Permission;
        for (const method of [
            'partnerStructureLog',
            'movePartnerCounterparty',
            'splitPartner',
            'mergePartners',
            'resolvePartnerReview',
        ] as const) {
            expect(
                Reflect.getMetadata(
                    PERMISSIONS_METADATA_KEY,
                    PartnerStructureResolver.prototype[method],
                ),
            ).toEqual([manage]);
        }
    });
});

describe('manual creation rules', () => {
    it('requires the responsible manager', () => {
        for (const responsibleAdministratorId of [undefined, null, ''] as const) {
            expect(() => assertManualCreate({ responsibleAdministratorId })).toThrow(
                PartnerRefusalError,
            );
        }
        expect(() => assertManualCreate({ responsibleAdministratorId: '7' })).not.toThrow();
    });

    it('bounds the sites linked at creation', () => {
        const siteIds = Array.from({ length: CREATE_SITES_MAX + 1 }, (_, i) => String(i));
        expect(() => assertManualCreate({ responsibleAdministratorId: '7', siteIds })).toThrow(
            PartnerRefusalError,
        );
        expect(() =>
            assertManualCreate({ responsibleAdministratorId: '7', siteIds: siteIds.slice(1) }),
        ).not.toThrow();
    });
});
