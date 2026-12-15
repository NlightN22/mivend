import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery, groupSubtreeSql, readAllByKeysetWarned } from 'shared';

import { PartnerRefusalError } from './partner-errors';
import { hasValidTaxId, type PopulationCounterparty } from './partner-population';

const READ_CEILING = 200_000;
const BATCH = 1000;
const SAMPLE_MAX = 20;

export interface WithoutTaxIdSample {
    counterpartyId: number;
    erpId: string;
    name: string;
}

export interface PopulationInput {
    counterparties: PopulationCounterparty[];
    alreadyLinked: number;
    withoutValidTaxId: number;
    withoutValidTaxIdSamples: WithoutTaxIdSample[];
}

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

// Input: unlinked counterparties of the group subtree with a valid tax id; the rest is counted, never written.
// Counterparties are never deleted, only deactivated; already linked ones are counted, not read.
@Injectable()
export class PartnerPopulationReaderService {
    constructor(private readonly connection: TransactionalConnection) {}

    async read(ctx: RequestContext, groupErpId: string): Promise<PopulationInput> {
        const [known] = await ctxQuery<Array<{ found: number }>>(
            this.connection,
            ctx,
            `SELECT 1 AS found FROM counterparty_group_erp WHERE "erpId" = $1 AND "isDeleted" = false LIMIT 1`,
            [groupErpId],
        );
        if (!known) throw new PartnerRefusalError('populationGroupUnknown');
        const subtree = groupSubtreeSql('$1::text[]');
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
                       AND c."isActive"
                       AND c."erpGroupLabel" IN ${groupSubtreeSql('$3::text[]')}
                       AND NOT EXISTS (SELECT 1 FROM partner_counterparty l
                                       WHERE l."counterpartyId" = c.id AND l."validTo" IS NULL)
                     ORDER BY c.id LIMIT $2`,
                    [afterId ?? 0, limit, [groupErpId]],
                ),
            'PartnerPopulation',
            BATCH,
            READ_CEILING,
        );
        const [{ linked }] = await ctxQuery<Array<{ linked: string }>>(
            this.connection,
            ctx,
            `SELECT count(DISTINCT l."counterpartyId") AS linked
             FROM partner_counterparty l JOIN counterparty c ON c.id = l."counterpartyId"
             WHERE l."validTo" IS NULL AND c."erpGroupLabel" IN ${subtree}`,
            [[groupErpId]],
        );
        const named = rows.map(row => ({ ...row, name: row.name ?? row.erpId }));
        const invalid = named.filter(row => !hasValidTaxId(row.taxId));
        return {
            counterparties: named.filter(row => hasValidTaxId(row.taxId)),
            alreadyLinked: Number(linked),
            withoutValidTaxId: invalid.length,
            withoutValidTaxIdSamples: invalid
                .slice(0, SAMPLE_MAX)
                .map(row => ({ counterpartyId: row.id, erpId: row.erpId, name: row.name })),
        };
    }
}
