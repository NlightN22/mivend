import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    Contract,
    ContractEditService,
    ContractEquipmentBlockService,
} from '@mivend/plugin-counterparty';

import type { TemplateLanguage } from '../templates/template-language';
import type { EquipmentAnnexSource } from './contract-equipment-annex';
import { loadEquipmentAnnex } from './contract-equipment-annex-source';
import { ContractDocument } from './contract-document.entity';
import { ContractDocumentService } from './contract-document.service';
import { CONTRACT_EQUIPMENT_ANNEX_KIND } from './contract-form-kinds';
import { ContractFormError } from './contract-form-error';

export interface EquipmentAnnexInput {
    equipmentDescription: string;
    language: TemplateLanguage;
}

export interface AnnexResidual {
    annex: ContractDocument;
    currency: string | null;
    shortfallMinor: string | null;
    valueMinor: string;
    writtenOffMinor: string | null;
    remainingMinor: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const annexTerms = (s: EquipmentAnnexSource): Partial<ContractDocument> => ({
    annexValueMinor: s.valueMinor,
    annexWriteOffPercent: s.writeOffPercent,
    annexBrandId: s.brandManufacturerId,
    annexTermFrom: s.validFrom,
    annexTermTo: s.validTo,
});

@Injectable()
export class EquipmentAnnexService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly edits: ContractEditService,
        private readonly documents: ContractDocumentService,
        private readonly blocks: ContractEquipmentBlockService,
    ) {}

    async issue(
        ctx: RequestContext,
        contractId: string,
        input: EquipmentAnnexInput,
    ): Promise<ContractDocument> {
        const contract = await this.edits.findVisible(ctx, contractId);
        if (!contract) throw new ContractFormError('contractNotFound');
        const equipment = await loadEquipmentAnnex(
            this.connection,
            ctx,
            this.blocks,
            contract,
            input.equipmentDescription,
        );
        return this.documents.issueForm(
            ctx,
            contract,
            CONTRACT_EQUIPMENT_ANNEX_KIND,
            { equipment },
            input.language,
            annexTerms(equipment),
        );
    }

    // The unrepaid part of an annex at its term end, computed from the terms printed on it.
    async residual(ctx: RequestContext, annexUuid: string): Promise<AnnexResidual> {
        const annex = await this.findAnnex(ctx, annexUuid);
        const contract = await this.edits.findVisible(ctx, annex.contractId);
        if (!contract) throw new ContractFormError('annexNotFound');
        return this.residualOf(ctx, contract, annex);
    }

    async residualOf(
        ctx: RequestContext,
        contract: Contract,
        annex: ContractDocument,
    ): Promise<AnnexResidual> {
        const terms = {
            equipmentValueMinor: annex.annexValueMinor,
            equipmentWriteOffPercent: annex.annexWriteOffPercent,
            brandManufacturerId: annex.annexBrandId,
            validFrom: annex.annexTermFrom,
            validTo: annex.annexTermTo,
        };
        const [block] = await this.blocks.forContracts(ctx, [
            { ...contract, ...terms, uuid: annex.uuid } as Contract,
        ]);
        if (!block || block.state !== 'OK') throw new ContractFormError('equipmentUnavailable');
        return {
            annex,
            currency: contract.currency,
            shortfallMinor: block.shortfallMinor,
            valueMinor: block.valueMinor,
            writtenOffMinor: block.writtenOffMinor,
            remainingMinor: block.remainingMinor,
        };
    }

    async findAnnex(ctx: RequestContext, uuid: string): Promise<ContractDocument> {
        const annex = UUID_RE.test(uuid)
            ? await this.connection
                  .getRepository(ctx, ContractDocument)
                  .findOne({ where: { uuid: uuid.toLowerCase() } })
            : null;
        if (!annex || annex.templateKind !== CONTRACT_EQUIPMENT_ANNEX_KIND) {
            throw new ContractFormError('annexNotFound');
        }
        return annex;
    }
}
