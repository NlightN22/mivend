import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractEditService } from '@mivend/plugin-counterparty';
import { NumberingService } from '@mivend/plugin-numbering';
import { randomUUID } from 'crypto';
import { withAggregateLock } from 'shared';

import type { TemplateLanguage } from '../templates/template-language';
import { ContractDocument } from './contract-document.entity';
import { ContractDocumentService } from './contract-document.service';
import { CONTRACT_EQUIPMENT_SETTLEMENT_KIND } from './contract-form-kinds';
import { ContractFormError } from './contract-form-error';
import { EquipmentAnnexService } from './equipment-annex.service';
import type { CarryOverInput, ReservedAnnex, SettlementActDetails } from './settlement-act-details';
import { isSettlementOutcome } from './settlement-act-outcomes';
import { boundedText, carryOverCountOf, validCarryOver } from './settlement-carry-over';

export type { CarryOverInput } from './settlement-act-details';

export interface EquipmentSettlementInput {
    annexUuid: string;
    outcome: string;
    language: TemplateLanguage;
    returnedEquipment?: string | null;
    carryOver?: CarryOverInput | null;
}

// Issuing the act only files it as pending; the annex is settled when the approval answers (EquipmentSettlementApplyService).
@Injectable()
export class EquipmentSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly documents: ContractDocumentService,
        private readonly annexes: EquipmentAnnexService,
        private readonly numbering: NumberingService,
    ) {}

    async issue(ctx: RequestContext, input: EquipmentSettlementInput): Promise<ContractDocument> {
        if (!isSettlementOutcome(input.outcome)) throw new ContractFormError('outcomeUnknown');
        const outcome = input.outcome;
        const returned = outcome === 'return' ? boundedText(input.returnedEquipment) : null;
        if (outcome === 'return' && !returned) {
            throw new ContractFormError('returnedEquipmentRequired');
        }
        const carry = outcome === 'carry_over' ? validCarryOver(input.carryOver) : null;
        const uuid = input.annexUuid.toLowerCase();
        return withAggregateLock(this.connection, ctx, `equipment-annex:${uuid}`, async tx => {
            const annex = await this.annexes.findAnnex(tx, uuid);
            const contract = await this.edits.findVisible(tx, annex.contractId);
            if (!contract) throw new ContractFormError('annexNotFound');
            if (annex.settlement) throw new ContractFormError('annexSettled');
            const live = await this.connection
                .getRepository(tx, ContractDocument)
                .findOneBy({ actAnnexUuid: annex.uuid, actState: 'pending' });
            if (live) throw new ContractFormError('actPending');
            const residual = await this.annexes.residualOf(tx, contract, annex);
            const { shortfallMinor, writtenOffMinor, remainingMinor } = residual;
            if (
                shortfallMinor === null ||
                writtenOffMinor === null ||
                remainingMinor === null ||
                !annex.annexTermTo ||
                BigInt(shortfallMinor) < 1n ||
                BigInt(shortfallMinor) > BigInt(residual.valueMinor)
            ) {
                throw new ContractFormError('noShortfall');
            }
            const reserved: ReservedAnnex | null = carry
                ? {
                      ...carry,
                      language: input.language,
                      uuid: randomUUID(),
                      number: await this.numbering.next(tx, 'contract-document'),
                  }
                : null;
            const details: SettlementActDetails = {
                annexNumber: annex.number,
                currency: contract.currency ?? '',
                amountMinor: shortfallMinor,
                equipment: {
                    valueMinor: residual.valueMinor,
                    writtenOffMinor,
                    remainingMinor,
                    termEnd: annex.annexTermTo,
                },
                carryOverCount: carry
                    ? await carryOverCountOf(this.connection, tx, annex.uuid)
                    : null,
                carryOver: reserved,
            };
            return this.documents.issueForm(
                tx,
                contract,
                CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
                {
                    settlement: {
                        annexNumber: annex.number,
                        annexDate: annex.issuedAt.toISOString().slice(0, 10),
                        termEnd: annex.annexTermTo,
                        valueMinor: residual.valueMinor,
                        shortfallMinor,
                        currency: contract.currency,
                        outcome,
                        returnedEquipment: returned,
                        newAnnex: reserved ? { number: reserved.number } : null,
                    },
                },
                input.language,
                {
                    actAnnexUuid: annex.uuid,
                    actOutcome: outcome,
                    returnedEquipment: returned,
                    actState: 'pending',
                    actDetails: details,
                },
            );
        });
    }
}
