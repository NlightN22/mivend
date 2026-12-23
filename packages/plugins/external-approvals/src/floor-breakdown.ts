import { httpsLink } from './request-links';

export interface RebateRefFact {
    number: string;
    ratePercent: number;
    uuid: string;
    kind: 'agreement' | 'program';
}

export interface FloorBreakdown {
    purchasePart: number;
    maxRebateReserve: number;
    rebateRefs: Array<{ number: string; ratePercent: number; url?: string }>;
}

const rebateRefUrl = (base: string | undefined, ref: RebateRefFact): string | undefined =>
    httpsLink(
        base,
        `/commercial-terms/${ref.kind === 'program' ? 'rebate-programs' : 'rebate-agreements'}/${ref.uuid}`,
    );

export interface AppliedDiscount {
    kind: string;
    percent: number;
    number: string | null;
}

const KIND_CODES: Record<string, string> = {
    setup: 'special-terms',
    promo: 'promo',
    ladder: 'ladder',
    grant: 'grant',
    manual: 'manual',
};

// Whole minor units, unlike floorPrice which leaves in currency units; the floor already includes the reserve, so the purchase part is the floor without it.
export function floorBreakdownOf(
    floorPrice: number,
    rebate: { reserve?: number; refs?: RebateRefFact[] } = {},
    managerPublicUrl?: string,
): FloorBreakdown {
    const reserve = rebate.reserve ?? 0;
    return {
        purchasePart: floorPrice - reserve,
        maxRebateReserve: reserve,
        rebateRefs:
            reserve > 0
                ? (rebate.refs ?? []).map(r => {
                      const url = rebateRefUrl(managerPublicUrl, r);
                      return { number: r.number, ratePercent: r.ratePercent, ...(url && { url }) };
                  })
                : [],
    };
}

// A stable code of the winning rule kind, never a display name; markups and list prices are not discounts.
export function appliedDiscountsOf(
    rows: Array<{ kind: string; percent: number | null }>,
): AppliedDiscount[] {
    return rows.flatMap(r => {
        const kind = KIND_CODES[r.kind];
        return kind && (r.percent ?? 0) > 0
            ? [{ kind, percent: r.percent as number, number: null }]
            : [];
    });
}

// A manual price replaced the rules, so the stored winner is stale for it.
export function lineAppliedDiscounts(
    manualPercent: number | null,
    winners: Array<{ kind: string; percent: number | null }>,
): AppliedDiscount[] {
    return appliedDiscountsOf(
        manualPercent === null ? winners : [{ kind: 'manual', percent: manualPercent }],
    );
}
