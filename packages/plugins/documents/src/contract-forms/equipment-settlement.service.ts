import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ContractEditService } from '@mivend/plugin-counterparty';
import { withAggregateLock } from 'shared';

import type { TemplateLanguage } from '../templates/template-language';
import type { EquipmentAnnexSource } from './contract-equipment-annex';
import { brandName, EQUIPMENT_DESCRIPTION_MAX } from './contract-equipment-annex-source';
import { ContractDocument } from './contract-document.entity';
import { ContractDocumentService } from './contract-document.service';
import {
    CONTRACT_EQUIPMENT_ANNEX_KIND,
    CONTRACT_EQUIPMENT_SETTLEMENT_KIND,
} from './contract-form-kinds';
import { ContractFormError } from './contract-form-error';
import { annexTerms, EquipmentAnnexService } from './equipment-annex.service';
import { isSettlementOutcome } from './settlement-act-outcomes';

export interface CarryOverInput {
    equipmentDescription: string;
    brandManufacturerId: string;
    writeOffPercent: string;
    termFrom: string;
    termTo: string;
}

export interface EquipmentSettlementInput {
    annexUuid: string;
    outcome: string;
    language: TemplateLanguage;
    returnedEquipment?: string | null;
    carryOver?: CarryOverInput | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
const boundedText = (v: string | null | undefined): string | null => {
    const t = (v ?? '').trim();
    return t === '' || t.length > EQUIPMENT_DESCRIPTION_MAX ? null : t;
};

function validCarryOver(c: CarryOverInput | null | undefined): CarryOverInput {
    const description = boundedText(c?.equipmentDescription);
    if (!description) throw new ContractFormError('equipmentDescriptionRequired');
    const brand = c?.brandManufacturerId?.trim();
    const percent = c?.writeOffPercent?.trim() ?? '';
    const from = c?.termFrom ?? '';
    const to = c?.termTo ?? '';
    if (
        !brand ||
        !PERCENT.test(percent) ||
        Number(percent) > 100 ||
        !ISO_DAY.test(from) ||
        !ISO_DAY.test(to) ||
        from > to
    ) {
        throw new ContractFormError('annexTermsInvalid');
    }
    return {
        equipmentDescription: description,
        brandManufacturerId: brand,
        writeOffPercent: Number(percent).toFixed(2),
        termFrom: from,
        termTo: to,
    };
}

// One act per annex closes its life cycle; carry-over also issues the next annex, all under the lock of the annex.
@Injectable()
export class EquipmentSettlementService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly documents: ContractDocumentService,
        private readonly annexes: EquipmentAnnexService,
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
            const residual = await this.annexes.residualOf(tx, contract, annex);
            if (residual.shortfallMinor === null) throw new ContractFormError('noShortfall');
            const shortfallMinor = residual.shortfallMinor;
            const nextSource = carry ? await this.nextAnnex(tx, carry, shortfallMinor) : null;
            const next = nextSource
                ? await this.documents.issueForm(
                      tx,
                      contract,
                      CONTRACT_EQUIPMENT_ANNEX_KIND,
                      { equipment: nextSource },
                      input.language,
                      { ...annexTerms(nextSource), previousAnnexUuid: annex.uuid },
                  )
                : null;
            const act = await this.documents.issueForm(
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
                        newAnnex: next
                            ? {
                                  number: next.number,
                                  date: next.issuedAt.toISOString().slice(0, 10),
                              }
                            : null,
                    },
                },
                input.language,
                { actAnnexUuid: annex.uuid, actOutcome: outcome, returnedEquipment: returned },
            );
            try {
                await this.connection.getRepository(tx, ContractDocument).save(
                    Object.assign(annex, {
                        settlement: outcome,
                        settledAt: new Date(),
                        settledByActUuid: act.uuid,
                    }),
                );
            } catch (e) {
                await this.documents.discard(act);
                if (next) await this.documents.discard(next);
                throw e;
            }
            return act;
        });
    }

    private async nextAnnex(
        tx: RequestContext,
        c: CarryOverInput,
        valueMinor: string,
    ): Promise<EquipmentAnnexSource> {
        return {
            description: c.equipmentDescription,
            brandName: await brandName(this.connection, tx, c.brandManufacturerId),
            brandManufacturerId: c.brandManufacturerId,
            valueMinor,
            writeOffPercent: c.writeOffPercent,
            validFrom: c.termFrom,
            validTo: c.termTo,
            remainingMinor: valueMinor,
        };
    }
}
