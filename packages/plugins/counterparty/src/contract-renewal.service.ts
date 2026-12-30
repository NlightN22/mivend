import { Injectable } from '@nestjs/common';
import { ID } from '@vendure/common/lib/shared-types';
import { EventBus, RequestContext, TransactionalConnection } from '@vendure/core';
import { RENEWAL_REFUSAL_MESSAGES, withAggregateLock } from 'shared';

import { ContractAmendmentService } from './contract-amendment.service';
import { ContractEditService } from './contract-edit.service';
import { ContractSettingsService } from './contract-settings.service';
import { ContractVersionedEvent } from './contract-versioned.event';
import { RenewalRefusedError, renewalTerm, type RenewalRequest } from './contract-term';
import { ContractAmendment } from './entities/contract-amendment.entity';
import { Contract } from './entities/contract.entity';

export interface RenewalResult {
    contract: Contract;
    amendment: ContractAmendment;
}

// An extension: validTo moves, validFrom and every other term stay; no approval is involved.
@Injectable()
export class ContractRenewalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly amendments: ContractAmendmentService,
        private readonly settings: ContractSettingsService,
        private readonly eventBus: EventBus,
    ) {}

    async renew(
        ctx: RequestContext,
        id: ID,
        request: RenewalRequest,
        batchUuid: string | null = null,
    ): Promise<RenewalResult> {
        const visible = await this.edits.findVisible(ctx, id);
        if (!visible)
            throw new RenewalRefusedError('not_found', RENEWAL_REFUSAL_MESSAGES.not_found);
        return withAggregateLock(this.connection, ctx, `contract:${visible.id}`, async tx => {
            const repo = this.connection.getRepository(tx, Contract);
            const contract = await repo.findOne({ where: { id: visible.id } });
            if (!contract)
                throw new RenewalRefusedError('not_found', RENEWAL_REFUSAL_MESSAGES.not_found);
            await this.edits.writableCounterparty(tx, contract.counterpartyId);
            if (!contract.isActive || contract.finishedOn) {
                throw new RenewalRefusedError('terminated', RENEWAL_REFUSAL_MESSAGES.terminated);
            }
            if (!contract.validTo) {
                throw new RenewalRefusedError('no_term', RENEWAL_REFUSAL_MESSAGES.no_term);
            }
            if (batchUuid && (await this.alreadyRenewedBy(tx, batchUuid, Number(contract.id)))) {
                throw new RenewalRefusedError(
                    'already_renewed',
                    RENEWAL_REFUSAL_MESSAGES.already_renewed,
                );
            }
            return this.extend(tx, contract, request, batchUuid, null);
        });
    }

    // The daily auto-renewal pass: no actor and no visibility scope; the caller holds the contract lock.
    extendByTerm(
        tx: RequestContext,
        contract: Contract,
        termMonths: number,
        reason: string,
    ): Promise<RenewalResult> {
        return this.extend(tx, contract, { termMonths }, null, reason);
    }

    private async extend(
        tx: RequestContext,
        contract: Contract,
        request: RenewalRequest,
        batchUuid: string | null,
        reason: string | null,
    ): Promise<RenewalResult> {
        const repo = this.connection.getRepository(tx, Contract);
        const term = renewalTerm(
            contract.validTo as string,
            request,
            await this.settings.maxTermMonths(tx),
        );
        const previous = contract.validTo;
        contract.validTo = term.validTo;
        contract.version += 1;
        const saved = await repo.save(contract);
        this.eventBus.publish(new ContractVersionedEvent(tx, saved.uuid, saved.version));
        const amendment = await this.amendments.append(tx, {
            contractId: Number(contract.id),
            type: 'extension',
            effectiveFrom: term.effectiveFrom,
            beforeValues: { validTo: previous },
            afterValues: { validTo: term.validTo },
            reason,
            batchUuid,
        });
        return { contract: saved, amendment };
    }

    private async alreadyRenewedBy(
        tx: RequestContext,
        batchUuid: string,
        contractId: number,
    ): Promise<boolean> {
        const found = await this.connection
            .getRepository(tx, ContractAmendment)
            .count({ where: { batchUuid, contractId } });
        return found > 0;
    }
}
