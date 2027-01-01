import { Inject, Injectable, Logger } from '@nestjs/common';
import { RequestContextService, TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import type { SettlementActDetails } from '@mivend/plugin-documents';
import { randomUUID } from 'crypto';
import { ctxQuery, ctxQueryBounded, partnerOwnerSql, withAggregateLock } from 'shared';

import { nonFulfilmentLockKey } from '../commitment-non-fulfilment/non-fulfilment-body';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS, loggerCtx } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { buildEquipmentSettlementBody } from './equipment-settlement-body';
import type { EquipmentSettlementFacts } from './equipment-settlement-body';

const MAX_CANDIDATES = 500;

// A pending act without a request row of its own; the partner, manager and owner come from the counterparty as for the shortfall notice.
const SELECT = `SELECT a.uuid::text AS "actUuid", a.number AS "actNumber", a."actOutcome" AS outcome,
        a."returnedEquipment", a."actDetails" AS details, to_char(a."issuedAt", 'YYYY-MM-DD') AS "issueDay",
        c.id AS "contractId", COALESCE(c."erpId", c.uuid::text) AS "contractRef",
        COALESCE(NULLIF(c.name, ''), c.number) AS "contractName",
        p.id AS "counterpartyId", COALESCE(NULLIF(p."erpId", ''), p.id::text) AS "counterpartyRef",
        COALESCE(NULLIF(p."shortName", ''), p."legalName") AS "counterpartyName",
        pa.id AS "partnerId", pa.uuid::text AS "partnerUuid", pa.number AS "partnerNumber", pa.name AS "partnerName",
        COALESCE(ad."customFieldsErpid", p."managerErpId") AS "managerErpId",
        COALESCE(ad."customFieldsErpid", p."managerErpId", (SELECT o."customFieldsErpid" FROM administrator o
            WHERE o.id::text = ${partnerOwnerSql('pa.id')}::text AND o."deletedAt" IS NULL)) AS "initiatorErpId"
    FROM contract_document a
    JOIN contract c ON c.id = a."contractId"
    JOIN counterparty p ON p.id::text = c."counterpartyId"
    JOIN partner_counterparty pc ON pc."counterpartyId" = p.id AND pc."validTo" IS NULL
    JOIN partner pa ON pa.id = pc."partnerId"
    LEFT JOIN administrator ad ON ad.id::text = p."assignedManagerId" AND ad."deletedAt" IS NULL
    WHERE a."actState" = 'pending' AND a."actDetails" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM external_commitment_non_fulfilment_request r WHERE r."documentUuid" = a.uuid)`;

type Candidate = Omit<EquipmentSettlementFacts, 'details'> & {
    details: SettlementActDetails;
    issueDay: string;
};

// Files one outbox row per pending settlement act, keyed by the act uuid; the sender calls Work later.
@Injectable()
export class EquipmentSettlementPlannerService {
    private readonly warned = new Set<string>();

    constructor(
        private readonly connection: TransactionalConnection,
        private readonly requestContextService: RequestContextService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    async planAll(): Promise<{ candidates: number; queued: number }> {
        const ctx = await this.requestContextService.create({ apiType: 'admin' });
        const candidates = await ctxQueryBounded<Candidate>(
            this.connection,
            ctx,
            `${SELECT} ORDER BY a."issuedAt"`,
            [],
            MAX_CANDIDATES,
        );
        let queued = 0;
        let failed = 0;
        for (const { actUuid } of candidates) {
            try {
                if (await this.file(ctx, actUuid)) queued += 1;
            } catch (error) {
                failed += 1;
                const text = error instanceof Error ? error.message : String(error);
                Logger.error(
                    `Equipment settlement request failed for ${actUuid}: ${text}`,
                    loggerCtx,
                );
            }
        }
        if (failed > 0)
            throw new Error(`Equipment settlement planning failed for ${failed} act(s)`);
        return { candidates: candidates.length, queued };
    }

    private file(ctx: RequestContext, uuid: string): Promise<boolean> {
        return withAggregateLock(this.connection, ctx, nonFulfilmentLockKey(uuid), async tx => {
            const [candidate] = await ctxQueryBounded<Candidate>(
                this.connection,
                tx,
                `${SELECT} AND a.uuid = $1`,
                [uuid],
                1,
            );
            if (!candidate) return false;
            const body = buildEquipmentSettlementBody(candidate, {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            });
            if (!body) {
                if (!this.warned.has(uuid)) {
                    this.warned.add(uuid);
                    Logger.warn(
                        `Settlement act ${uuid}: a field of the equipment settlement request cannot be filled`,
                        loggerCtx,
                    );
                }
                return false;
            }
            const inserted = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                tx,
                `INSERT INTO external_commitment_non_fulfilment_request
                    (uuid, "documentUuid", "periodEnd", "documentVersion", "requestBody", "idempotencyKey", status, "nextRetryAt")
                 VALUES (gen_random_uuid(), $1, $2, 1, $3, $4, 'queued', now())
                 ON CONFLICT ("documentUuid", "periodEnd") DO NOTHING RETURNING id`,
                [uuid, candidate.issueDay, body, randomUUID()],
            );
            return inserted.length > 0;
        });
    }
}
