import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { CATEGORY_SLUG_PREFIX, ctxQuery } from 'shared';

import type { RebateAgreement } from '../entities/rebate-agreement.entity';
import type { RebateFactPort } from '../rebate-fact-source';
import type { RebateGoodsCondition } from '../rebate-turnover-filter';
import type { AnnexScope, NamedGoodsCondition } from './rebate-annex-values';
import { RebateDocumentError } from './rebate-document-error';
import type { ReportSlice } from './rebate-report-values';

const NAME_SQL = {
    productIds: `SELECT DISTINCT ON (p."customFieldsExternalid") p."customFieldsExternalid" AS key, t.name
          FROM product p JOIN product_translation t ON t."baseId" = p.id
         WHERE p."customFieldsExternalid" = ANY($1) ORDER BY p."customFieldsExternalid", (t."languageCode" = 'ru') DESC`,
    manufacturerIds: `SELECT "externalId" AS key, name FROM manufacturer WHERE "externalId" = ANY($1)`,
    productCategoryIds: `SELECT DISTINCT ON (slug) slug AS key, name FROM collection_translation
         WHERE slug = ANY($1) ORDER BY slug, ("languageCode" = 'ru') DESC`,
};

async function namesOf(
    connection: TransactionalConnection,
    ctx: RequestContext,
    list: keyof typeof NAME_SQL,
    erpIds: string[],
): Promise<string[]> {
    if (erpIds.length === 0) return [];
    const prefix = list === 'productCategoryIds' ? CATEGORY_SLUG_PREFIX : '';
    const keys = erpIds.map(id => `${prefix}${id}`);
    const rows = await ctxQuery<Array<{ key: string; name: string | null }>>(
        connection,
        ctx,
        NAME_SQL[list],
        [keys],
    );
    const byKey = new Map(rows.map(r => [r.key, r.name]));
    return keys.map(key => {
        const name = byKey.get(key);
        if (!name) throw new RebateDocumentError('scopeUnknown');
        return name;
    });
}

// The same filter the accrual counts turnover by, with names instead of ids; whatever cannot be named is refused.
export async function annexScope(
    connection: TransactionalConnection,
    ctx: RequestContext,
    facts: RebateFactPort,
    agreement: RebateAgreement,
): Promise<AnnexScope> {
    const filter = await facts.scopeFilter(
        ctx,
        { kind: 'agreement', uuid: agreement.uuid },
        agreement.partnerUuid,
    );
    if (!filter || filter === 'outside' || filter.counterpartyIds?.length === 0) {
        throw new RebateDocumentError('scopeUnknown');
    }
    const named = async (c: RebateGoodsCondition): Promise<NamedGoodsCondition> => ({
        products: await namesOf(connection, ctx, 'productIds', c.productIds ?? []),
        brands: await namesOf(connection, ctx, 'manufacturerIds', c.manufacturerIds ?? []),
        categories: await namesOf(
            connection,
            ctx,
            'productCategoryIds',
            c.productCategoryIds ?? [],
        ),
    });
    const scope: AnnexScope = { include: [], exclude: [], counterparties: null };
    for (const c of filter.include) scope.include.push(await named(c));
    for (const c of filter.exclude) scope.exclude.push(await named(c));
    if (filter.counterpartyIds) {
        const rows = await ctxQuery<Array<{ name: string }>>(
            connection,
            ctx,
            `SELECT "legalName" AS name FROM counterparty WHERE id = ANY($1) ORDER BY "legalName"`,
            [filter.counterpartyIds],
        );
        scope.counterparties = rows.map(r => r.name);
    }
    return scope;
}

interface SliceRow {
    sliceFrom: string;
    sliceTo: string;
    factBase: string;
    volumeKg: string | null;
    ratePercent: string;
    amountAccrued: string;
    factDataDate: Date;
}

// A slice belongs to the month its last day falls in; at most one accrual and one reversal a day.
export async function monthSlices(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreement: RebateAgreement,
    month: { from: string; to: string },
): Promise<{ slices: ReportSlice[]; accruedToDate: number }> {
    const params = [agreement.uuid, agreement.version, month.to];
    const rows = await ctxQuery<SliceRow[]>(
        connection,
        ctx,
        `SELECT "sliceFrom"::text AS "sliceFrom", "sliceTo"::text AS "sliceTo", "factBase", "volumeKg", "ratePercent",
                "amountAccrued", "factDataDate"
           FROM rebate_accrual_slice
          WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 AND "sliceTo" <= $3::date AND "sliceTo" >= $4::date
          ORDER BY "sliceTo", id LIMIT 100`,
        [...params, month.from],
    );
    const [total] = await ctxQuery<Array<{ sum: string }>>(
        connection,
        ctx,
        `SELECT COALESCE(SUM("amountAccrued"), 0)::text AS sum FROM rebate_accrual_slice
          WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 AND "sliceTo" <= $3::date`,
        params,
    );
    return {
        slices: rows.map(r => ({
            sliceFrom: r.sliceFrom,
            sliceTo: r.sliceTo,
            factBase: Number(r.factBase),
            volumeKg: r.volumeKg === null ? null : Number(r.volumeKg),
            ratePercent: Number(r.ratePercent),
            amountAccrued: Number(r.amountAccrued),
            factDataDate: r.factDataDate,
        })),
        accruedToDate: Number(total.sum),
    };
}
