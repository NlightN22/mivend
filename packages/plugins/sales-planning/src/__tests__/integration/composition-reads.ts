import type { CompositionFixture } from './composition-fixture';

// The (counterparty of the mirror partner, product) pairs a version froze, as its composition tabs show them.
export async function frozenPairs(f: CompositionFixture, versionId: number): Promise<string[]> {
    const rows = await f.dataSource.query(
        `SELECT (SELECT c."erpId" FROM partner_counterparty pc JOIN counterparty c ON c.id = pc."counterpartyId"
                  JOIN partner p ON p.id = pc."partnerId" WHERE p.uuid = r."partnerUuid" LIMIT 1) || ':' || r."productErpId" AS "pair"
         FROM "sales_plan_version_range" r WHERE r."versionId" = $1 ORDER BY 1`,
        [versionId],
    );
    return rows.map((row: { pair: string }) => row.pair);
}
