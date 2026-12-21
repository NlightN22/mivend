import { UserInputError, type RequestContext, type TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

export const MAX_QUANTITY = 1_000_000;
export const MAX_BUNDLE_PARTS = 10;

export interface GiftMechanic {
    triggerProductId: string;
    triggerQuantity: number;
    giftProductId: string;
    giftQuantity: number;
}

export interface BundlePart {
    productId: string;
    quantity: number;
}

export interface BundleMechanic {
    percent: number;
    parts: BundlePart[];
}

export interface QuantityMechanicInput {
    percent?: number | null;
    ladder?: unknown;
    gift?: GiftMechanic | null;
    bundle?: BundleMechanic | null;
}

const isQuantity = (value: unknown): boolean =>
    Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_QUANTITY;
const isProductId = (value: unknown): boolean => /^[1-9][0-9]{0,8}$/.test(String(value));

export function giftIssues(gift: GiftMechanic): string[] {
    const issues: string[] = [];
    if (!isProductId(gift.triggerProductId)) issues.push('triggerProduct');
    if (!isProductId(gift.giftProductId)) issues.push('giftProduct');
    if (!isQuantity(gift.triggerQuantity)) issues.push('triggerQuantity');
    if (!isQuantity(gift.giftQuantity)) issues.push('giftQuantity');
    return issues;
}

export function bundleIssues(bundle: BundleMechanic): string[] {
    const issues: string[] = [];
    const parts = bundle.parts ?? [];
    if (!Number.isInteger(bundle.percent) || bundle.percent < 1 || bundle.percent > 100) {
        issues.push('percent');
    }
    if (parts.length < 2 || parts.length > MAX_BUNDLE_PARTS) issues.push('parts');
    if (parts.some(p => !isProductId(p.productId) || !isQuantity(p.quantity))) {
        issues.push('part');
    }
    if (new Set(parts.map(p => String(p.productId))).size !== parts.length) {
        issues.push('duplicate');
    }
    return issues;
}

// A gift is a free amount of the 100 percent kind; the approval route reads it as 100.
export function validateQuantityMechanic(
    input: QuantityMechanicInput,
): { kind: 'gift' | 'bundle'; percent: number } | null {
    const { gift, bundle } = input;
    if (!gift && !bundle) return null;
    const hasPercent = input.percent != null || !!input.ladder;
    if (hasPercent || (gift && bundle)) {
        throw new UserInputError('Give exactly one of percent, steps, gift and bundle');
    }
    const issues = gift ? giftIssues(gift) : bundleIssues(bundle as BundleMechanic);
    if (issues.length > 0) throw new UserInputError(`mechanic.INVALID ${issues.join(',')}`);
    return gift ? { kind: 'gift', percent: 100 } : { kind: 'bundle', percent: bundle!.percent };
}

export const mechanicProductIds = (m: GiftMechanic | BundleMechanic): string[] =>
    'parts' in m
        ? m.parts.map(p => String(p.productId))
        : [String(m.triggerProductId), String(m.giftProductId)];

// The ERP id is what orders are counted by; a product without one cannot take part.
export async function productErpIds(
    connection: TransactionalConnection,
    ctx: RequestContext,
    productIds: string[],
): Promise<Map<string, string>> {
    const ids = [...new Set(productIds.map(Number))];
    const rows = await ctxQuery<Array<{ id: string; erpId: string | null }>>(
        connection,
        ctx,
        `SELECT id::text AS id, "customFieldsExternalid" AS "erpId" FROM product
          WHERE id = ANY($1::int[]) AND "deletedAt" IS NULL`,
        [ids],
    );
    const erpIds = new Map(rows.filter(r => r.erpId).map(r => [r.id, r.erpId as string]));
    if (erpIds.size !== ids.length) throw new UserInputError('A chosen product is unknown');
    return erpIds;
}
