import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    CounterpartyService,
    applyCounterpartyFilterParameter,
    type CounterpartyFilterParameter,
} from '@mivend/plugin-counterparty';
import { clampSkip, clampTake, partnerOwnerSql } from 'shared';

const TAKE_CEILING = 50;

const CURRENT_PARTNER_SQL = `FROM partner_counterparty pc JOIN partner p ON p.id = pc."partnerId"
    WHERE pc."counterpartyId" = c.id AND pc."validTo" IS NULL AND p."retiredIntoPartnerId" IS NULL LIMIT 1`;

export interface BranchlessCounterpartyDto {
    counterpartyId: number;
    erpId: string;
    name: string;
    taxId: string;
    partnerId: number | null;
    partnerNumber: string;
    partnerName: string;
    responsibleName: string;
}

interface Row {
    counterpartyId: string;
    erpId: string | null;
    name: string | null;
    taxId: string | null;
    partnerId: string | null;
    partnerNumber: string | null;
    partnerName: string | null;
    responsibleName: string | null;
}

export interface BranchlessArgs {
    filter?: CounterpartyFilterParameter | null;
    take?: number | null;
    skip?: number | null;
}

// Active counterparties no branch rule resolved (#65, #124), inside the caller's counterparty scope; assigned by an override.
@Injectable()
export class PartnerBranchlessWorklistService {
    constructor(private readonly counterparties: CounterpartyService) {}

    async list(
        ctx: RequestContext,
        args: BranchlessArgs,
    ): Promise<{ items: BranchlessCounterpartyDto[]; totalItems: number }> {
        const qb = (await this.counterparties.visibleFilteredQb(ctx, {}, true))
            .andWhere('c."isActive" = true')
            .andWhere('c."branchId" IS NULL');
        applyCounterpartyFilterParameter(qb, args.filter ?? undefined);
        const counted = await qb
            .clone()
            .select('count(*)', 'total')
            .orderBy()
            .getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const owner = `(SELECT ${partnerOwnerSql('p.id')} ${CURRENT_PARTNER_SQL})`;
        const rows = await qb
            .select('"c"."id"', 'counterpartyId')
            .addSelect('"c"."erpId"', 'erpId')
            .addSelect(`COALESCE(NULLIF("c"."shortName", ''), "c"."legalName")`, 'name')
            .addSelect('"c"."inn"', 'taxId')
            .addSelect(`(SELECT p.id ${CURRENT_PARTNER_SQL})`, 'partnerId')
            .addSelect(`(SELECT p.number ${CURRENT_PARTNER_SQL})`, 'partnerNumber')
            .addSelect(`(SELECT p.name ${CURRENT_PARTNER_SQL})`, 'partnerName')
            .addSelect(
                `(SELECT btrim(concat("a"."firstName", ' ', "a"."lastName")) FROM "administrator" "a" WHERE "a"."id"::text = ${owner})`,
                'responsibleName',
            )
            .orderBy(`COALESCE(NULLIF("c"."shortName", ''), "c"."legalName")`, 'ASC')
            .addOrderBy('"c"."id"', 'ASC')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return {
            items: rows.map(row => ({
                counterpartyId: Number(row.counterpartyId),
                erpId: row.erpId ?? '',
                name: row.name ?? row.erpId ?? '',
                taxId: row.taxId ?? '',
                partnerId: row.partnerId === null ? null : Number(row.partnerId),
                partnerNumber: row.partnerNumber ?? '',
                partnerName: row.partnerName ?? '',
                responsibleName: row.responsibleName ?? '',
            })),
            totalItems,
        };
    }
}
