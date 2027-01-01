import { Inject, Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection, UserInputError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { ContractEquipmentBlockService } from '@mivend/plugin-counterparty';
import { ContractLimitRequestPort } from '@mivend/plugin-partners';
import type { ContractLimitChangePayload } from '@mivend/plugin-partners';
import { randomUUID } from 'crypto';
import { ctxQuery } from 'shared';

import { ExternalContractLimitApprovalRequest } from '../entities/external-contract-limit-approval-request.entity';
import { DEFAULT_SOURCE_ID, EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';
import { equipmentField, equipmentForContractLines } from '../equipment/equipment-field';
import { equipmentNote } from '../equipment/equipment-note';
import { buildContractLimitBody } from './contract-limit-body';
import { CreditQualityService } from './credit-quality.service';

interface FactsRow {
    uuid: string;
    number: string;
    version: number;
    status: string;
    initiatorErpId: string;
    payload: ContractLimitChangePayload;
    counterpartyId: number;
    counterpartyErpId: string;
    managerErpId: string | null;
}

const FACTS_SQL = `SELECT r.uuid, r.number, r.version, r.status, r."initiatorErpId", r.payload,
        c.id AS "counterpartyId", c."erpId" AS "counterpartyErpId", c."managerErpId"
    FROM contract_limit_change_request r JOIN counterparty c ON c.id = r."counterpartyId"
    WHERE r.id = $1`;

// Writes the outbox row inside the filing transaction; the sender task does the HTTP call later.
@Injectable()
export class ContractLimitApprovalRequestService implements OnApplicationBootstrap {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly port: ContractLimitRequestPort,
        private readonly quality: CreditQualityService,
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
            throw new UserInputError('The limit change request is not submitted');
        }
        const { payload } = row;
        const blocks = await this.equipment.forCounterparties(ctx, [String(row.counterpartyId)]);
        const body = buildContractLimitBody(
            {
                requestUuid: row.uuid,
                number: row.number,
                version: row.version,
                counterpartyId: row.counterpartyId,
                counterpartyErpId: row.counterpartyErpId,
                counterpartyName: payload.counterpartyName,
                currency: payload.currency,
                lines: payload.lines,
                quality: await this.quality.forCounterparty(
                    ctx,
                    row.counterpartyId,
                    payload.currency,
                ),
                justification: payload.justification,
                equipmentNote: equipmentNote(blocks),
                equipment: equipmentField(
                    equipmentForContractLines(blocks, payload.lines),
                    payload.currency,
                ),
                initiatorErpId: row.initiatorErpId,
                managerErpId: row.managerErpId,
            },
            {
                sourceId: this.options.sourceId ?? DEFAULT_SOURCE_ID,
                managerPublicUrl: this.options.managerPublicUrl,
            },
        );
        await this.connection
            .getRepository(ctx, ExternalContractLimitApprovalRequest)
            .createQueryBuilder()
            .insert()
            .values({
                uuid: randomUUID(),
                limitRequestId: requestId,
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
