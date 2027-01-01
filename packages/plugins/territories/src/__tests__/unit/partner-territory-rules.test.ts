import { describe, expect, it } from 'vitest';

import {
    blockingMember,
    overlapsExisting,
    type DerivedMember,
    type ExistingMember,
} from '../../partner-territory/partner-territory-rules';

const row = (over: Partial<DerivedMember> = {}): DerivedMember => ({
    partnerId: 1,
    territoryId: 10,
    channelId: 1,
    kind: 'primary',
    validFrom: '2026-01-01',
    ...over,
});
const member = (base: DerivedMember, validTo: string | null = null): ExistingMember => ({
    ...base,
    validTo,
});
const DAY = '2026-06-01';

describe('overlapsExisting', () => {
    it('treats a primary member of another territory in the same channel as taken, a closed one as free', () => {
        expect(overlapsExisting(row(), [member(row({ territoryId: 11 }))], DAY)).toBe(true);
        expect(overlapsExisting(row(), [member(row({ territoryId: 11 }), DAY)], DAY)).toBe(false);
    });

    it('treats a primary member of another channel as taken: one primary territory per partner', () => {
        const other = member(row({ territoryId: 20, channelId: 2 }));
        expect(overlapsExisting(row(), [other], DAY)).toBe(true);
        expect(blockingMember(row(), [other], DAY)).toBe(other);
    });

    it('treats the primary member of another partner as free', () => {
        expect(overlapsExisting(row(), [member(row({ partnerId: 2 }))], DAY)).toBe(false);
    });

    it('treats a scheduled end in the future as still taken', () => {
        expect(overlapsExisting(row(), [member(row({ territoryId: 11 }), '2026-07-01')], DAY)).toBe(
            true,
        );
    });

    it('treats a product member as taken only in the same territory', () => {
        const product = row({ kind: 'product' });
        const other = member(row({ kind: 'product', territoryId: 11 }));
        expect(overlapsExisting(product, [other], DAY)).toBe(false);
        expect(overlapsExisting(product, [member(product)], DAY)).toBe(true);
        expect(overlapsExisting(product, [member(row({ territoryId: 11 }))], DAY)).toBe(false);
    });
});
