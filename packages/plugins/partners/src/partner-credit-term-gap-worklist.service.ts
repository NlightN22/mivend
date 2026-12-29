import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import {
    applyListFilter,
    applyListSort,
    clampSkip,
    clampTake,
    partnerOwnerSql,
    type ListFilter,
    type ListQueryConfig,
    type ListSort,
} from 'shared';

import { Partner } from './entities/partner.entity';
import { creditTermGapRowsSql } from './partner-credit-term-gap-sql';
import { PartnerScopeService } from './partner-scope.service';

const TAKE_CEILING = 50;

export interface CreditTermGapDto {
    id: string;
    gapCode: string;
    partnerId: number;
    partnerNumber: string;
    partnerName: string;
    counterpartyId: number | null;
    counterpartyName: string | null;
    contractId: string | null;
    contractNumber: string | null;
    contractDays: number | null;
    counterpartyDays: number | null;
    partnerDays: number | null;
    responsibleId: string | null;
    responsibleName: string;
}

interface Row extends Omit<CreditTermGapDto, 'partnerId' | 'counterpartyId' | 'responsibleName'> {
    partnerId: string;
    counterpartyId: string | null;
    contractDays: number | null;
    responsibleName: string | null;
}

const CONFIG: ListQueryConfig = {
    fields: {
        gapCode: {
            kind: 'string',
            sql: '"g"."gapCode"',
            operators: ['eq', 'notEq', 'in', 'notIn'],
        },
        partnerId: {
            kind: 'string',
            sql: '"g"."partnerId"::text',
            operators: ['eq', 'notEq', 'in', 'notIn'],
        },
        responsibleId: {
            kind: 'string',
            sql: partnerOwnerSql('"g"."partnerId"'),
            operators: ['eq', 'notEq', 'in', 'notIn'],
        },
        name: { kind: 'string', sql: '"g"."partnerName"', containsAlsoSql: '"g"."partnerNumber"' },
        partnerNumber: { kind: 'string', sql: '"g"."partnerNumber"' },
        contractDays: { kind: 'number', sql: '"g"."contractDays"' },
    },
    sortable: ['name', 'partnerNumber', 'gapCode', 'contractDays'],
    paramPrefix: 'gapFilter',
    defaultSql: '"g"."partnerName"',
    tiebreakerSql: '"g"."id"',
};

// Gaps in the credit terms of partners that have a limit, over the contracts the caller's scope reaches.
@Injectable()
export class PartnerCreditTermGapWorklistService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        args: {
            filter?: ListFilter | null;
            sort?: ListSort | null;
            take?: number | null;
            skip?: number | null;
        },
    ): Promise<{ items: CreditTermGapDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && scope.administratorIds.length === 0) return { items: [], totalItems: 0 };
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        const qb = this.connection
            .getRepository(ctx, Partner)
            .manager.createQueryBuilder()
            .select('1')
            .from(
                creditTermGapRowsSql({ owned: !scope.all, visibleSql: visible?.sql ?? null }),
                'g',
            );
        if (!scope.all) qb.setParameters({ gapOwners: scope.administratorIds });
        if (visible) qb.setParameters(visible.params);
        applyListFilter(CONFIG, qb, args.filter ?? undefined);
        const counted = await qb.clone().select('count(*)', 'total').getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const owner = partnerOwnerSql('"g"."partnerId"');
        applyListSort(
            CONFIG,
            qb,
            args.sort && Object.keys(args.sort).length ? args.sort : { name: 'ASC' },
        );
        const rows = await qb
            .select('"g".*')
            .addSelect(owner, 'responsibleId')
            .addSelect(
                `(SELECT btrim(concat("a"."firstName", ' ', "a"."lastName")) FROM "administrator" "a" WHERE "a"."id"::text = ${owner})`,
                'responsibleName',
            )
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return {
            items: rows.map(r => ({
                ...r,
                partnerId: Number(r.partnerId),
                counterpartyId: r.counterpartyId === null ? null : Number(r.counterpartyId),
                responsibleName: r.responsibleName ?? '',
            })),
            totalItems,
        };
    }
}
