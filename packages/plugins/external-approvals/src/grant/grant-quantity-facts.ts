import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { GrantBenefitFacts } from './grant-benefit-note';

export interface QuantityPayload {
    gift?: {
        triggerProductId: string;
        triggerQuantity: number;
        giftProductId: string;
        giftQuantity: number;
    } | null;
    bundle?: { percent: number; parts: Array<{ productId: string; quantity: number }> } | null;
}

// The gift and bundle products are named for the approver; the ids are local product ids.
export async function quantityFacts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    payload: QuantityPayload,
): Promise<Pick<GrantBenefitFacts, 'gift' | 'bundle'>> {
    const { gift, bundle } = payload;
    const ids = gift
        ? [gift.triggerProductId, gift.giftProductId]
        : (bundle?.parts.map(p => p.productId) ?? []);
    if (ids.length === 0) return {};
    const rows = await ctxQuery<Array<{ id: string; name: string }>>(
        connection,
        ctx,
        `SELECT p.id::text AS id,
                COALESCE((SELECT pt.name FROM product_translation pt WHERE pt."baseId" = p.id
                           ORDER BY (pt."languageCode" = $2) DESC, pt.id LIMIT 1), p.id::text) AS name
           FROM product p WHERE p.id = ANY($1::int[])`,
        [ids.map(Number), ctx.languageCode],
    );
    const name = (id: string): string => rows.find(r => r.id === String(id))?.name ?? String(id);
    if (gift) {
        return {
            gift: {
                triggerName: name(gift.triggerProductId),
                triggerQuantity: gift.triggerQuantity,
                giftName: name(gift.giftProductId),
                giftQuantity: gift.giftQuantity,
            },
        };
    }
    return {
        bundle: {
            percent: (bundle as NonNullable<typeof bundle>).percent,
            parts: (bundle as NonNullable<typeof bundle>).parts.map(p => ({
                name: name(p.productId),
                quantity: p.quantity,
            })),
        },
    };
}
