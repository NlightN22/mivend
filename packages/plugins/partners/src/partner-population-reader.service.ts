import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, readAllByKeysetWarned } from 'shared';

import type { PopulationCounterparty } from './partner-population';

const READ_CEILING = 200_000;
const BATCH = 1000;

interface Row {
    id: number;
    erpId: string;
    name: string | null;
    taxId: string | null;
    registrationCode: string | null;
    holdingErpId: string | null;
    managerId: string | null;
    isActive: boolean;
    createdAt: Date;
}

// Counterparties are never deleted, only deactivated; already linked ones are counted, not read.
@Injectable()
export class PartnerPopulationReaderService {
    constructor(private readonly connection: TransactionalConnection) {}

    async read(
        ctx: RequestContext,
    ): Promise<{ counterparties: PopulationCounterparty[]; alreadyLinked: number }> {
        const rows = await readAllByKeysetWarned<Row>(
            (afterId, limit) =>
                ctxQuery<Row[]>(
                    this.connection,
                    ctx,
                    `SELECT c.id, c."erpId", COALESCE(e.name, c."shortName", c."legalName") AS name,
                        c.inn AS "taxId", c.kpp AS "registrationCode", e."holdingErpId",
                        c."assignedManagerId" AS "managerId", c."isActive", c."createdAt"
                     FROM counterparty c
                     LEFT JOIN counterparty_erp e ON e."erpId" = c."erpId"
                     WHERE c.id > $1
                       AND NOT EXISTS (SELECT 1 FROM partner_counterparty l
                                       WHERE l."counterpartyId" = c.id AND l."validTo" IS NULL)
                     ORDER BY c.id LIMIT $2`,
                    [afterId ?? 0, limit],
                ),
            'PartnerPopulation',
            BATCH,
            READ_CEILING,
        );
        const [{ linked }] = await ctxQuery<Array<{ linked: string }>>(
            this.connection,
            ctx,
            `SELECT count(DISTINCT "counterpartyId") AS linked FROM partner_counterparty WHERE "validTo" IS NULL`,
        );
        return {
            counterparties: rows.map(row => ({ ...row, name: row.name ?? row.erpId })),
            alreadyLinked: Number(linked),
        };
    }
}
