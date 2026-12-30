import type { DataSource } from 'typeorm';

// A part needs a total and a reconciled split: one unit per partner line (or per childless line), summed up.
export async function giveTotals(dataSource: DataSource, versionId: number): Promise<void> {
    await dataSource.query(
        `UPDATE "sales_plan_line" SET "amount" = 1 WHERE "versionId" = $1 AND "kind" = 'partner'`,
        [versionId],
    );
    for (const [kind, below] of [
        ['manager', 'partner'],
        ['head', 'manager'],
        ['department', 'head'],
    ]) {
        await dataSource.query(
            `UPDATE "sales_plan_line" l SET "amount" = (SELECT COALESCE(NULLIF(sum(c."amount"), 0), 1) FROM "sales_plan_line" c
             WHERE c."parentLineId" = l."id" AND c."kind" = $3) WHERE l."versionId" = $1 AND l."kind" = $2`,
            [versionId, kind, below],
        );
    }
}
