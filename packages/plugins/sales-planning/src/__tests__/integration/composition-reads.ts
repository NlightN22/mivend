import type { CompositionFixture } from './composition-fixture';

// The (customer, product) pairs a version froze, as its composition tabs show them.
export async function frozenPairs(f: CompositionFixture, versionId: number): Promise<string[]> {
    const rows = await f.dataSource.query(
        `SELECT "customerErpId" || ':' || "productErpId" AS "pair" FROM "sales_plan_version_range"
         WHERE "versionId" = $1 ORDER BY 1`,
        [versionId],
    );
    return rows.map((row: { pair: string }) => row.pair);
}
