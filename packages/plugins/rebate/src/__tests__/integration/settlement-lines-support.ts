import type { DataSource } from 'typeorm';

import type { SalesLine } from '../../rebate-sales-lines';

// The settlement tables as the migration leaves them, and a fake analytics source of lines.
export async function createSettlementTables(db: DataSource): Promise<void> {
    await db.query(`CREATE TABLE rebate_settlement ("volumeKg" numeric(15,3), "unweighedAmount" bigint, id serial primary key, assortment jsonb, "baseFigure" jsonb, uuid uuid, number varchar unique, "agreementUuid" uuid,
        "agreementVersion" int, "periodFrom" date, "periodTo" date, "factBase" bigint, "ratePercent" numeric(9,4),
        "settledBefore" bigint, amount bigint, "adjustmentAmount" bigint default 0, "programUuid" uuid, status varchar default 'created',
        kind varchar not null default 'regular', "correctsSettlementUuid" uuid, "recalculationVersion" int not null default 0,
        revision int default 0, "overlapTrace" jsonb, "reviewedAt" timestamp, "erpTransferStatus" varchar default 'not_sent', "createdAt" timestamp default now())`);
    await db.query(
        `CREATE UNIQUE INDEX settlement_period ON rebate_settlement ("agreementUuid", "periodFrom", "periodTo") WHERE kind = 'regular'`,
    );
    await db.query(
        `CREATE UNIQUE INDEX settlement_recovery ON rebate_settlement ("correctsSettlementUuid", "recalculationVersion") WHERE kind = 'recovery'`,
    );
    await db.query(`CREATE TABLE rebate_settlement_line (id serial primary key, "createdAt" timestamp default now(), "updatedAt" timestamp default now(),
        "settlementUuid" uuid, "documentId" varchar, "documentType" varchar, "documentDate" date, "documentNumber" varchar, "baseDocumentId" varchar,
        "productErpId" varchar, quantity numeric(18,3), "baseAmount" bigint, "rebateAmount" bigint,
        unique ("settlementUuid", "documentId", "productErpId"))`);
}

export const sale = (
    documentId: string,
    documentDate: string,
    productErpId: string,
    baseAmount: number,
): SalesLine => ({
    documentId,
    documentType: 'sale',
    documentDate,
    documentNumber: `N-${documentId}`,
    baseDocumentId: null,
    productErpId,
    quantity: 1000,
    baseAmount,
});

export const saleReturn = (
    documentId: string,
    documentDate: string,
    productErpId: string,
    baseAmount: number,
    baseDocumentId: string | null,
): SalesLine => ({
    documentId,
    documentType: 'return',
    documentDate,
    documentNumber: `N-${documentId}`,
    baseDocumentId,
    productErpId,
    quantity: -1000,
    baseAmount: -Math.abs(baseAmount),
});

// Stands for RebateSalesLinesPort: documents by date window, narrowed to the ids when asked for some (as the adapter does).
export class FakeSalesLines {
    docs: SalesLine[] = [];
    unknown = false;
    // Products of each assortment item, keyed `kind:erpId`.
    itemProducts: Record<string, string[]> = {};

    itemLines = async (
        ctx: unknown,
        owner: unknown,
        q: { from: string; to: string },
        items: Array<{ kind: string; erpId: string }>,
    ): Promise<SalesLine[][] | null> => {
        const all = await this.lines(ctx, owner, q);
        if (!all) return null;
        return items.map(i =>
            all.filter(d =>
                (this.itemProducts[`${i.kind}:${i.erpId}`] ?? []).includes(d.productErpId),
            ),
        );
    };

    lines = async (
        _ctx: unknown,
        _owner: unknown,
        q: { from: string; to: string; documentIds?: string[] },
    ): Promise<SalesLine[] | null> => {
        if (this.unknown) return null;
        return this.docs.filter(
            d =>
                d.documentDate >= q.from &&
                d.documentDate <= q.to &&
                (!q.documentIds?.length || q.documentIds.includes(d.documentId)),
        );
    };
}
