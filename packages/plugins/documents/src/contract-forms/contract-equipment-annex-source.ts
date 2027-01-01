import { RequestContext, TransactionalConnection } from '@vendure/core';
import type { Contract, ContractEquipmentBlockService } from '@mivend/plugin-counterparty';
import { ctxQuery } from 'shared';

import type { EquipmentAnnexSource } from './contract-equipment-annex';
import { ContractFormError } from './contract-form-error';

export const EQUIPMENT_DESCRIPTION_MAX = 4000;

export async function brandName(
    connection: TransactionalConnection,
    ctx: RequestContext,
    manufacturerId: string,
): Promise<string> {
    const [row] = await ctxQuery<Array<{ name: string }>>(
        connection,
        ctx,
        `SELECT COALESCE("name", "externalId") AS name FROM manufacturer WHERE "externalId" = $1`,
        [manufacturerId],
    );
    return row?.name ?? manufacturerId;
}

// The block is computed at the print date; a turnover that could not be read refuses the print, never prints zeros.
export async function loadEquipmentAnnex(
    connection: TransactionalConnection,
    ctx: RequestContext,
    blocks: ContractEquipmentBlockService,
    contract: Contract,
    description: string | null,
): Promise<EquipmentAnnexSource> {
    const [block] = await blocks.forContracts(ctx, [contract]);
    if (!block) throw new ContractFormError('noEquipment');
    const text = (description ?? '').trim();
    if (text === '' || text.length > EQUIPMENT_DESCRIPTION_MAX) {
        throw new ContractFormError('equipmentDescriptionRequired');
    }
    if (block.state !== 'OK' || block.remainingMinor === null) {
        throw new ContractFormError('equipmentUnavailable');
    }
    return {
        description: text,
        brandManufacturerId: block.brandManufacturerId,
        brandName: block.brandManufacturerId
            ? await brandName(connection, ctx, block.brandManufacturerId)
            : null,
        valueMinor: block.valueMinor,
        writeOffPercent: block.writeOffPercent,
        validFrom: block.validFrom,
        validTo: block.validTo,
        remainingMinor: block.remainingMinor,
    };
}
