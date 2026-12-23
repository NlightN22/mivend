import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { assertWithinCeiling, ctxQueryBounded, KEYSET_CEILING, QueryTooLargeError } from 'shared';

import { RebateGoodsScopePort } from './rebate-goods-scope.port';
import { validateScale, type RebateScaleStep } from './rebate-scale';

const MAX_DOCUMENTS = 200;
const PRODUCT_CHUNK = 1000;
const PPM_PER_PERCENT = 10_000;

export class RebateReserveUnreadableError extends Error {
    constructor(readonly reason: string) {
        super(`The rebate reserve cannot be read: ${reason}`);
    }
}

export interface RebateReserveRef {
    number: string;
    ratePercent: number;
    uuid: string;
    kind: 'agreement' | 'program';
}

export interface RebateReserveRate {
    ppm: number;
    refs: RebateReserveRef[];
}

interface LiveDocument {
    scale: RebateScaleStep[];
    goodsScopeUuid: string | null;
    label: string;
    uuid: string;
    kind: RebateReserveRef['kind'];
}

// The highest scale step is the most the partner can still earn; rates are whole millionths of the sale price.
export function highestRatePpm(scale: RebateScaleStep[]): number {
    if (validateScale(scale).length > 0) throw new RebateReserveUnreadableError('invalid scale');
    return Math.round(Math.max(...scale.map(s => s.ratePercent)) * PPM_PER_PERCENT);
}

// Per variant, the sum over the live agreements and joined programs of the partner that cover it, then the highest over the partners.
@Injectable()
export class RebateReserveRateService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly goods: RebateGoodsScopePort,
    ) {}

    async maxRates(
        ctx: RequestContext,
        partnerUuids: string[],
        productByVariant: Map<string, number>,
    ): Promise<Map<string, RebateReserveRate>> {
        try {
            return await this.compute(ctx, partnerUuids, productByVariant);
        } catch (error) {
            if (error instanceof QueryTooLargeError)
                throw new RebateReserveUnreadableError('too many documents or products');
            throw error;
        }
    }

    async maxRatesPpm(
        ctx: RequestContext,
        partnerUuids: string[],
        productByVariant: Map<string, number>,
    ): Promise<Map<string, number>> {
        const rates = await this.maxRates(ctx, partnerUuids, productByVariant);
        return new Map([...rates].map(([variantId, r]) => [variantId, r.ppm]));
    }

    private async compute(
        ctx: RequestContext,
        partnerUuids: string[],
        productByVariant: Map<string, number>,
    ): Promise<Map<string, RebateReserveRate>> {
        const rates = new Map<string, RebateReserveRate>();
        const products = [...new Set(productByVariant.values())];
        assertWithinCeiling(products, KEYSET_CEILING);
        for (const partnerUuid of [...new Set(partnerUuids)]) {
            const documents = await this.liveDocuments(ctx, partnerUuid);
            const sums = new Map<string, RebateReserveRate>();
            for (const doc of documents) {
                const covered = await this.covered(ctx, doc, products);
                const ppm = highestRatePpm(doc.scale);
                for (const [variantId, productId] of productByVariant) {
                    if (covered.has(productId)) {
                        const sum = sums.get(variantId) ?? { ppm: 0, refs: [] };
                        sum.ppm += ppm;
                        sum.refs.push({
                            number: doc.label,
                            ratePercent: ppm / PPM_PER_PERCENT,
                            uuid: doc.uuid,
                            kind: doc.kind,
                        });
                        sums.set(variantId, sum);
                    }
                }
            }
            for (const [variantId, sum] of sums) {
                if (sum.ppm > (rates.get(variantId)?.ppm ?? 0)) rates.set(variantId, sum);
            }
        }
        return rates;
    }

    private async liveDocuments(ctx: RequestContext, partnerUuid: string): Promise<LiveDocument[]> {
        const agreements = await ctxQueryBounded<{
            number: string;
            uuid: string;
            scale: RebateScaleStep[];
        }>(
            this.connection,
            ctx,
            `SELECT number, uuid, scale FROM rebate_agreement
              WHERE "partnerUuid" = $1 AND status IN ('active', 'suspended')
                AND "periodFrom" <= current_date AND "periodTo" >= current_date`,
            [partnerUuid],
            MAX_DOCUMENTS,
        );
        const programs = await ctxQueryBounded<{
            number: string;
            uuid: string;
            scale: RebateScaleStep[];
        }>(
            this.connection,
            ctx,
            `SELECT g.number, g.uuid, g.scale FROM rebate_program g
               JOIN rebate_program_participation pp ON pp."programUuid" = g.uuid
              WHERE pp."partnerUuid" = $1 AND pp.status = 'joined' AND g.status IN ('active', 'suspended')
                AND g."periodFrom" <= current_date AND g."periodTo" >= current_date`,
            [partnerUuid],
            MAX_DOCUMENTS,
        );
        const goodsScopes = await this.goodsScopes(
            ctx,
            agreements.map(a => a.uuid),
        );
        return [
            ...agreements.map(a => ({
                scale: a.scale,
                goodsScopeUuid: goodsScopes.get(a.uuid) ?? null,
                label: a.number,
                uuid: a.uuid,
                kind: 'agreement' as const,
            })),
            ...programs.map(p => ({
                scale: p.scale,
                goodsScopeUuid: null,
                label: p.number,
                uuid: p.uuid,
                kind: 'program' as const,
            })),
        ];
    }

    private async goodsScopes(
        ctx: RequestContext,
        ownerUuids: string[],
    ): Promise<Map<string, string>> {
        if (ownerUuids.length === 0) return new Map();
        const rows = await ctxQueryBounded<{ ownerUuid: string; uuid: string }>(
            this.connection,
            ctx,
            `SELECT "ownerUuid", uuid FROM applicability_scope
              WHERE "ownerType" = 'rebate-agreement' AND purpose = 'goods' AND "ownerUuid" = ANY($1::uuid[])`,
            [ownerUuids],
            MAX_DOCUMENTS,
        );
        return new Map(rows.map(r => [r.ownerUuid, r.uuid]));
    }

    // A document without a goods scope covers every product; an undecided verdict is never read as "not covered".
    private async covered(
        ctx: RequestContext,
        doc: LiveDocument,
        products: number[],
    ): Promise<Set<number>> {
        if (!doc.goodsScopeUuid) return new Set(products);
        const covered = new Set<number>();
        for (let i = 0; i < products.length; i += PRODUCT_CHUNK) {
            const chunk = products.slice(i, i + PRODUCT_CHUNK);
            const verdicts = await this.goods.evaluateProducts(ctx, doc.goodsScopeUuid, chunk);
            for (const id of chunk) {
                const verdict = verdicts.get(id) ?? 'unknown';
                if (verdict === 'unknown') {
                    throw new RebateReserveUnreadableError(`goods scope of ${doc.label}`);
                }
                if (verdict === 'matched') covered.add(id);
            }
        }
        return covered;
    }
}
