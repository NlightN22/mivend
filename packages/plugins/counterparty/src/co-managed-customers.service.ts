import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

export const MAX_CO_MANAGED_PAIRS = 50_000;

@Injectable()
export class CoManagedCustomersService {
    constructor(private readonly connection: TransactionalConnection) {}

    // Per manager ERP id, the customers the ERP lists the manager on without being their main manager.
    // The ids are not cut to the caller's visibility; QueryTooLargeError above the ceiling.
    async of(
        ctx: RequestContext,
        managerErpIds: readonly string[],
    ): Promise<Map<string, string[]>> {
        const result = new Map<string, string[]>(managerErpIds.map(id => [id, []]));
        if (result.size === 0) return result;
        const rows = await ctxQueryBounded<{ managerId: string; customerId: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT m.id AS "managerId", e."erpId" AS "customerId"
               FROM counterparty_erp e
              CROSS JOIN LATERAL jsonb_array_elements_text(e."managerIds"::jsonb) AS m(id)
              WHERE e."managerIds" IS NOT NULL AND m.id = ANY($1::text[])
                AND e."managerId" IS DISTINCT FROM m.id
              ORDER BY 1, 2`,
            [[...result.keys()]],
            MAX_CO_MANAGED_PAIRS,
        );
        for (const row of rows) result.get(row.managerId)?.push(row.customerId);
        return result;
    }
}
