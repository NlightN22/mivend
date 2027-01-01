import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { EQUIPMENT_DESCRIPTION_MAX } from './contract-equipment-annex-source';
import { ContractFormError } from './contract-form-error';
import type { CarryOverInput } from './settlement-act-details';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const PERCENT = /^\d{1,3}(\.\d{1,2})?$/;
export const MAX_CARRY_OVER_COUNT = 1000;

export const boundedText = (v: string | null | undefined): string | null => {
    const t = (v ?? '').trim();
    return t === '' || t.length > EQUIPMENT_DESCRIPTION_MAX ? null : t;
};

export function validCarryOver(c: CarryOverInput | null | undefined): CarryOverInput {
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

// The number of earlier carry-overs of the debt: annexes behind this one in the chain of previousAnnexUuid links.
export async function carryOverCountOf(
    connection: TransactionalConnection,
    ctx: RequestContext,
    annexUuid: string,
): Promise<number> {
    const [row] = await ctxQueryBounded<{ n: string }>(
        connection,
        ctx,
        `WITH RECURSIVE chain(uuid, prev, depth) AS (
            SELECT uuid, "previousAnnexUuid", 0 FROM contract_document WHERE uuid = $1
            UNION ALL
            SELECT d.uuid, d."previousAnnexUuid", c.depth + 1
              FROM contract_document d JOIN chain c ON d.uuid = c.prev WHERE c.depth < $2)
         SELECT count(*)::text AS n FROM chain WHERE uuid <> $1`,
        [annexUuid, MAX_CARRY_OVER_COUNT],
        1,
    );
    return Math.min(Number(row?.n ?? 0), MAX_CARRY_OVER_COUNT);
}
