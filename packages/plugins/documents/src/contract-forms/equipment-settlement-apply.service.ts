import { Injectable, Logger } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Contract, ContractEditService } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import { loggerCtx } from '../constants';
import { brandName } from './contract-equipment-annex-source';
import type { EquipmentAnnexSource } from './contract-equipment-annex';
import { ContractDocument } from './contract-document.entity';
import { ContractFormError } from './contract-form-error';
import { ContractDocumentService } from './contract-document.service';
import { CONTRACT_EQUIPMENT_ANNEX_KIND } from './contract-form-kinds';
import { annexTerms } from './equipment-annex.service';
import type { ReservedAnnex } from './settlement-act-details';

export type SettlementApplyOutcome =
    | { kind: 'settled' }
    | { kind: 'voided' }
    | { kind: 'cancelled' }
    | { kind: 'ignored'; reason: string };

// Applies the approval answer to a pending act under the lock of its annex; a repeated or unknown answer changes nothing.
@Injectable()
export class EquipmentSettlementApplyService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly documents: ContractDocumentService,
        private readonly edits: ContractEditService,
    ) {}

    // Refuses an act the caller cannot see or that is not waiting for approval.
    async assertWithdrawable(ctx: RequestContext, actUuid: string): Promise<void> {
        const act = await this.connection
            .getRepository(ctx, ContractDocument)
            .findOneBy({ uuid: actUuid.toLowerCase() });
        if (!act?.actAnnexUuid || !(await this.edits.findVisible(ctx, act.contractId))) {
            throw new ContractFormError('annexNotFound');
        }
        if (act.actState !== 'pending') throw new ContractFormError('actNotPending');
    }

    async applyResult(
        ctx: RequestContext,
        actUuid: string,
        result: 'approved' | 'rejected' | 'cancelled',
    ): Promise<SettlementApplyOutcome> {
        const repo = this.connection.getRepository(ctx, ContractDocument);
        const known = await repo.findOneBy({ uuid: actUuid });
        if (!known?.actAnnexUuid) return this.ignore(actUuid, 'is not a settlement act');
        const annexUuid = known.actAnnexUuid;
        return withAggregateLock(this.connection, ctx, `equipment-annex:${annexUuid}`, async tx => {
            const docs = this.connection.getRepository(tx, ContractDocument);
            const act = await docs.findOneBy({ uuid: actUuid });
            if (!act || act.actState !== 'pending') {
                return this.ignore(actUuid, `is already ${act?.actState ?? 'gone'}`);
            }
            if (result !== 'approved') {
                const actState = result === 'rejected' ? 'voided' : 'cancelled';
                await docs.save(Object.assign(act, { actState }));
                return { kind: actState };
            }
            const annex = await docs.findOneBy({ uuid: annexUuid });
            const contract = await this.connection
                .getRepository(tx, Contract)
                .findOneBy({ id: act.contractId });
            if (!annex || !contract || annex.settlement) {
                return this.ignore(actUuid, 'has no open annex or contract');
            }
            const reserved = act.actDetails?.carryOver ?? null;
            const next = reserved ? await this.issueNext(tx, contract, annex, act, reserved) : null;
            try {
                await docs.save(
                    Object.assign(annex, {
                        settlement: act.actOutcome,
                        settledAt: new Date(),
                        settledByActUuid: act.uuid,
                    }),
                );
                await docs.save(Object.assign(act, { actState: 'approved' }));
            } catch (e) {
                if (next) await this.documents.discard(next);
                throw e;
            }
            return { kind: 'settled' };
        });
    }

    private ignore(actUuid: string, why: string): SettlementApplyOutcome {
        const reason = `The act ${why}`;
        Logger.warn(`Settlement result for ${actUuid} ignored: ${reason}`, loggerCtx);
        return { kind: 'ignored', reason };
    }

    private async issueNext(
        tx: RequestContext,
        contract: Contract,
        annex: ContractDocument,
        act: ContractDocument,
        r: ReservedAnnex,
    ): Promise<ContractDocument> {
        const valueMinor = act.actDetails?.amountMinor as string;
        const source: EquipmentAnnexSource = {
            description: r.equipmentDescription,
            brandName: await brandName(this.connection, tx, r.brandManufacturerId),
            brandManufacturerId: r.brandManufacturerId,
            valueMinor,
            writeOffPercent: r.writeOffPercent,
            validFrom: r.termFrom,
            validTo: r.termTo,
            remainingMinor: valueMinor,
        };
        return this.documents.issueForm(
            tx,
            contract,
            CONTRACT_EQUIPMENT_ANNEX_KIND,
            { equipment: source },
            r.language,
            {
                ...annexTerms(source),
                previousAnnexUuid: annex.uuid,
                uuid: r.uuid,
                number: r.number,
                issuedByName: act.issuedByName,
            },
        );
    }
}
