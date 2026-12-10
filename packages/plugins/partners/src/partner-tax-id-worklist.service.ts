import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    CounterpartyService,
    applyCounterpartyFilterParameter,
    type CounterpartyFilterParameter,
} from '@mivend/plugin-counterparty';
import { clampSkip, clampTake } from 'shared';

import { taxIdDefect, type TaxIdDefect } from './partner-population';
import { VALID_TAX_ID_SQL } from './partner-tax-id-sql';

const TAKE_CEILING = 50;

export interface TaxIdDefectDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    taxId: string;
    groupName: string;
    managerName: string;
    reason: TaxIdDefect;
}

interface Row {
    counterpartyId: string;
    erpId: string;
    name: string | null;
    taxId: string | null;
    groupName: string | null;
    managerName: string | null;
}

// Read-only fix list for the ERP: what the partner population skips, inside the caller's counterparty scope.
@Injectable()
export class PartnerTaxIdWorklistService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async list(
        ctx: RequestContext,
        args: {
            filter?: CounterpartyFilterParameter | null;
            take?: number | null;
            skip?: number | null;
        },
    ): Promise<{ items: TaxIdDefectDto[]; totalItems: number }> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {})).andWhere(
            `NOT (${VALID_TAX_ID_SQL})`,
        );
        applyCounterpartyFilterParameter(qb, args.filter ?? undefined);
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const rows = await qb
            .select('"c"."id"', 'counterpartyId')
            .addSelect('"c"."erpId"', 'erpId')
            .addSelect(`COALESCE(NULLIF("c"."shortName", ''), "c"."legalName")`, 'name')
            .addSelect('"c"."inn"', 'taxId')
            .addSelect(
                `COALESCE((SELECT NULLIF(g."name", '') FROM counterparty_group_erp g
                    WHERE g."erpId" = "c"."erpGroupLabel" LIMIT 1), "c"."erpGroupLabel")`,
                'groupName',
            )
            .addSelect(
                `COALESCE((SELECT NULLIF(u."fullName", '') FROM erp_user u
                    WHERE u."erpId" = "c"."managerErpId" LIMIT 1), "c"."managerErpId")`,
                'managerName',
            )
            .orderBy('"c"."shortName"', 'ASC')
            .addOrderBy('"c"."id"', 'ASC')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return { items: rows.map(toDto), totalItems };
    }
}

function toDto(row: Row): TaxIdDefectDto {
    return {
        counterpartyId: Number(row.counterpartyId),
        erpId: row.erpId,
        name: row.name ?? row.erpId,
        taxId: row.taxId ?? '',
        groupName: row.groupName ?? '',
        managerName: row.managerName ?? '',
        reason: taxIdDefect(row.taxId) ?? 'EMPTY',
    };
}
