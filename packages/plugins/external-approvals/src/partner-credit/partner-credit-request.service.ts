import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ContractEquipmentBlockService, limitContractSql } from '@mivend/plugin-counterparty';
import { PartnerCreditRequestPort } from '@mivend/plugin-partners';
import type { PartnerCreditChangePayload } from '@mivend/plugin-partners';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalPartnerCreditApprovalRequest } from '../entities/external-partner-credit-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { equipmentField } from '../equipment/equipment-field';
import { equipmentNote } from '../equipment/equipment-note';
import { buildPartnerCreditBody, MAX_COUNTERPARTIES } from './partner-credit-body';
import type { PartnerCreditCounterpartyFact } from './partner-credit-body';

interface FactsRow {
    uuid: string;
    number: string;
    version: number;
    status: string;
    initiatorErpId: string;
    payload: PartnerCreditChangePayload;
    partnerUuid: string;
    partnerId: number;
}

interface CounterpartyRow {
    counterpartyId: number;
    mainContractId: number | null;
    erpId: string;
    name: string;
    pool: string;
    termDays: number | null;
    total: string;
}

const FACTS_SQL = `SELECT r.uuid, r.number, r.version, r.status, r."initiatorErpId", r.payload, p.uuid AS "partnerUuid", p.id AS "partnerId"
    FROM partner_credit_change_request r JOIN partner p ON p.id = r."partnerId" WHERE r.id = $1`;

const COUNTERPARTIES_SQL = `SELECT c.id AS "counterpartyId",
    MAX(CASE WHEN k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId" THEN k.id END) AS "mainContractId",
    c."erpId", COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name,
    COALESCE(SUM(CASE WHEN k."creditLimit" ~ '^[0-9]+(\\.[0-9]+)?$' AND k."controlledIndividually" IS NOT TRUE
        THEN k."creditLimit"::numeric END), 0) AS pool,
    MAX(CASE WHEN k."erpId" IS NOT NULL AND k."erpId" = c."mainContractId" THEN k."debtDaysLimit" END) AS "termDays",
    COUNT(*) OVER () AS total
    FROM partner_counterparty o JOIN counterparty c ON c.id = o."counterpartyId"
    LEFT JOIN contract k ON k."counterpartyId" = c.id::text AND k."isActive" AND ${limitContractSql('k')}
    WHERE o."partnerId" = (SELECT "partnerId" FROM partner_credit_change_request WHERE id = $1)
      AND o."validTo" IS NULL AND c."erpId" IS NOT NULL
    GROUP BY c.id ORDER BY c.id LIMIT ${MAX_COUNTERPARTIES}`;

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class PartnerCreditApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: PartnerCreditRequestPort,
        private readonly equipment: ContractEquipmentBlockService,
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    onApplicationBootstrap(): void {
        if (this.options.instanceType !== 'central') return;
        this.port.register({ enqueue: (ctx, id) => this.enqueue(ctx, id) });
    }

    // One row per request version: a repeat of the same filing is a no-op.
    async enqueue(ctx: RequestContext, requestId: number): Promise<void> {
        const [row] = await ctxQuery<FactsRow[]>(this.connection, ctx, FACTS_SQL, [requestId]);
        if (!row || row.status !== 'submitted') {
            throw new UserInputError('The credit change request is not submitted');
        }
        const rows = await ctxQuery<CounterpartyRow[]>(this.connection, ctx, COUNTERPARTIES_SQL, [
            requestId,
        ]);
        const counterparties: PartnerCreditCounterpartyFact[] = rows.map(c => ({
            id: c.erpId,
            name: c.name,
            poolAmount: Number(c.pool),
            mainContractTermDays: c.termDays ?? 0,
            counterpartyId: Number(c.counterpartyId),
            mainContractId: c.mainContractId === null ? null : Number(c.mainContractId),
        }));
        const { payload } = row;
        const blocks = await this.equipment.forCounterparties(
            ctx,
            rows.map(c => String(c.counterpartyId)),
        );
        const body = buildPartnerCreditBody(
            {
                requestUuid: row.uuid,
                number: row.number,
                version: row.version,
                partnerUuid: row.partnerUuid,
                partnerId: Number(row.partnerId),
                partnerNumber: payload.partnerNumber,
                partnerName: payload.partnerName,
                currency: payload.currency,
                currentAmount: payload.currentAmount,
                requestedAmount: payload.requestedAmount,
                currentTermDays: payload.currentTermDays,
                requestedTermDays: payload.requestedTermDays,
                counterparties,
                counterpartiesTotal: rows.length ? Number(rows[0].total) : 0,
                justification: payload.justification,
                equipmentNote: equipmentNote(blocks),
                equipment: equipmentField(blocks, payload.currency),
                initiatorErpId: row.initiatorErpId,
                lines: payload.lines,
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalPartnerCreditApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                creditRequestId: requestId,
                documentUuid: row.uuid,
                documentVersion: row.version,
                requestBody: body as never,
                idempotencyKey: randomUUID(),
                status: 'queued',
                nextRetryAt: new Date(),
            })
            .orIgnore()
            .execute();
    }
}
