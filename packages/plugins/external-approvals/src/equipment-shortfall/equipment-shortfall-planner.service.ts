import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { Contract, ContractEquipmentBlockService, localIsoDay } from '@mivend/plugin-counterparty';
import { randomUUID } from 'crypto';
import { ctxQuery, ctxQueryBounded, partnerOwnerSql, withAggregateLock } from 'shared';

import { nonFulfilmentLockKey } from '../commitment-non-fulfilment/non-fulfilment-body';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildEquipmentShortfallBody } from './equipment-shortfall-body';
import type { EquipmentShortfallFacts } from './equipment-shortfall-body';

const MAX_CANDIDATES = 5_000;
const DAY = (column: string): string => `to_char(${column}, 'YYYY-MM-DD')`;

// One request per contract ever: the contract uuid is the document id and a request of any period blocks a second one.
const BASE = `SELECT c.uuid::text AS "contractUuid", c.number AS "contractNumber", c.id AS "contractId",
        COALESCE(m.name, c."brandManufacturerId") AS "brandName", c."equipmentValueMinor"::text AS "valueMinor",
        c."equipmentWriteOffPercent"::text AS "writeOffPercent", ${DAY('c."validFrom"')} AS "periodStart",
        ${DAY('c."validTo"')} AS "periodEnd",
        COALESCE(pa.name, NULLIF(p."shortName", ''), p."legalName") AS "partnerName",
        COALESCE(a."customFieldsErpid", p."managerErpId") AS "managerErpId",
        COALESCE(a."customFieldsErpid", p."managerErpId", (SELECT o."customFieldsErpid" FROM administrator o
            WHERE o.id::text = ${partnerOwnerSql('pa.id')}::text AND o."deletedAt" IS NULL)) AS "initiatorErpId"
    FROM contract c
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    LEFT JOIN manufacturer m ON m."externalId" = c."brandManufacturerId"
    LEFT JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    LEFT JOIN partner pa ON pa.id = pc."partnerId"
    LEFT JOIN administrator a ON a.id::text = p."assignedManagerId" AND a."deletedAt" IS NULL
    WHERE c."isActive" AND p."isActive" AND c."equipmentValueMinor" IS NOT NULL
      AND c."equipmentWriteOffPercent" IS NOT NULL AND c."validTo" < $1::date
      AND c.number ~ '^[0-9]{1,18}$'
      AND NOT EXISTS (SELECT 1 FROM external_commitment_non_fulfilment_request r WHERE r."documentUuid" = c.uuid)`;

// What can be decided in SQL is decided here, so a contract that can never be filed does not occupy the capped candidate list; newest term ends first.
const select = (extra: string, order: string): string =>
    `SELECT * FROM (${BASE} ${extra}) s WHERE s."initiatorErpId" <> '' AND s."partnerName" <> '' ${order}`;

type Candidate = Omit<EquipmentShortfallFacts, 'writtenOffMinor' | 'currency'>;

@Injectable()
export class EquipmentShortfallPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly blocks: ContractEquipmentBlockService,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(now = new Date()): Promise<{ candidates: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const today = localIsoDay(now);
        const candidates = await ctxQueryBounded<Candidate>(
            this.connection,
            ctx,
            select('', 'ORDER BY s."periodEnd" DESC, s."contractId"'),
            [today],
            MAX_CANDIDATES,
        );
        let queued = 0;
        let failed = 0;
        for (const candidate of candidates) {
            try {
                if (await this.file(ctx, today, candidate.contractUuid)) queued += 1;
            } catch (error) {
                failed += 1;
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(
                    `Equipment shortfall request failed for ${candidate.contractUuid}: ${text}`,
                    loggerCtx,
                );
            }
        }
        if (failed > 0)
            throw new Error(`Equipment shortfall planning failed for ${failed} contract(s)`);
        return { candidates: candidates.length, queued };
    }

    private file(ctx: RequestContext, today: string, uuid: string): Promise<boolean> {
        return withAggregateLock(this.connection, ctx, nonFulfilmentLockKey(uuid), async txCtx => {
            const [candidate] = await ctxQueryBounded<Candidate>(
                this.connection,
                txCtx,
                select('AND c.uuid = $2', ''),
                [today, uuid],
                1,
            );
            if (!candidate) return false;
            const contract = await this.connection
                .getRepository(txCtx, Contract)
                .findOneBy({ uuid });
            const [block] = contract ? await this.blocks.forContracts(txCtx, [contract]) : [];
            if (!block || block.state !== 'OK' || !block.shortfallMinor || !block.writtenOffMinor) {
                return false;
            }
            const body = buildEquipmentShortfallBody(
                { ...candidate, currency: block.currency, writtenOffMinor: block.writtenOffMinor },
                {
                    sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                    managerPublicUrl: this.options.managerPublicUrl,
                },
            );
            if (!body) {
                if (!this.warned.has(uuid)) {
                    this.warned.add(uuid);
                    Logger.warn(
                        `Contract ${uuid}: no initiator, partner, digit number or public URL for an equipment shortfall request`,
                        loggerCtx,
                    );
                }
                return false;
            }
            const inserted = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                txCtx,
                `INSERT INTO external_commitment_non_fulfilment_request
                    (uuid, "documentUuid", "periodEnd", "documentVersion", "requestBody", "idempotencyKey", status, "nextRetryAt")
                 VALUES (gen_random_uuid(), $1, $2, 1, $3, $4, 'queued', now())
                 ON CONFLICT ("documentUuid", "periodEnd") DO NOTHING RETURNING id`,
                [uuid, candidate.periodEnd, body, randomUUID()],
            );
            return inserted.length > 0;
        });
    }
}
