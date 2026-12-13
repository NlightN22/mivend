import { describe, expect, it } from 'vitest';

import { parityReason } from '../../partner-territory/territory-parity-rules';

describe('parity reason', () => {
    it('agreeing sides have no reason', () => {
        expect(
            parityReason({
                side: 'both',
                hasLink: true,
                partnerHasTerritory: true,
                kindDiffers: false,
            }),
        ).toBeNull();
    });

    it('a stored member without a link is no-partner, whatever the partner facts say', () => {
        expect(
            parityReason({
                side: 'stored',
                hasLink: false,
                partnerHasTerritory: false,
                kindDiffers: false,
            }),
        ).toBe('no-partner');
    });

    it('a stored member of a linked partner without a channel member is partner-has-no-territory', () => {
        expect(
            parityReason({
                side: 'stored',
                hasLink: true,
                partnerHasTerritory: false,
                kindDiffers: false,
            }),
        ).toBe('partner-has-no-territory');
    });

    it('a stored member of a linked partner that sits elsewhere is partner-in-other-territory', () => {
        expect(
            parityReason({
                side: 'stored',
                hasLink: true,
                partnerHasTerritory: true,
                kindDiffers: false,
            }),
        ).toBe('partner-in-other-territory');
    });

    it('a derived member without a stored twin is not-in-stored', () => {
        expect(
            parityReason({
                side: 'derived',
                hasLink: true,
                partnerHasTerritory: true,
                kindDiffers: false,
            }),
        ).toBe('not-in-stored');
    });

    it('the same territory held with another kind is kind-differs on either side', () => {
        for (const side of ['stored', 'derived'] as const) {
            expect(
                parityReason({ side, hasLink: true, partnerHasTerritory: true, kindDiffers: true }),
            ).toBe('kind-differs');
        }
    });
});
