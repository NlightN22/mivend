import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { applyListFilter, clampSkip, clampTake, type ListFilter } from 'shared';

import { Partner } from './entities/partner.entity';
import { partnerGroupNamesSql, partnerTaxIdsSql } from './partner-defect-columns-sql';
import { partnerListFields, type VisibleCounterparties } from './partner-list-query';
import { similarNameKeySql } from './partner-similar-name-sql';
import { PartnerScopeService } from './partner-scope.service';

const TAKE_CEILING = 50;

export interface SimilarNamePartnerDto {
    id: number;
    number: string;
    name: string;
    groupKey: string;
    groupSize: number;
    responsibleId: string | null;
    responsibleName: string;
    counterpartyCount: number;
    taxIds: string[];
    groupNames: string[];
    createdAt: Date;
}

interface Row {
    id: string;
    number: string;
    name: string;
    groupKey: string;
    groupSize: string;
    responsibleId: string | null;
    responsibleName: string | null;
    counterpartyCount: string;
    taxIds: string[];
    groupNames: string[];
    createdAt: Date;
}

const config = (visible: VisibleCounterparties | null): Parameters<typeof applyListFilter>[0] => {
    const base = partnerListFields(visible);
    return {
        fields: {
            name: base.name,
            responsibleId: base.responsibleId,
            inn: base.inn,
            counterpartyName: base.counterpartyName,
            groupSize: { kind: 'number', sql: '"p"."groupSize"' },
        },
        sortable: [],
        paramPrefix: 'similarFilter',
        defaultSql: '"p"."groupKey"',
        tiebreakerSql: '"p"."id"',
    };
};

// Live active partners whose normalised name is shared by two or more of them inside the caller's partner scope.
@Injectable()
export class PartnerSimilarNamesWorklistService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
        private readonly counterparties: CounterpartyService,
    ) {}

    async list(
        ctx: RequestContext,
        args: { filter?: ListFilter | null; take?: number | null; skip?: number | null },
    ): Promise<{ items: SimilarNamePartnerDto[]; totalItems: number }> {
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && scope.administratorIds.length === 0) return { items: [], totalItems: 0 };
        const visible = await this.counterparties.visibleIdsSql(ctx);
        const seen = visible ? ` AND "l"."counterpartyId"::text IN (${visible.sql})` : '';
        const open = `"l"."partnerId" = "p"."id" AND "l"."validTo" IS NULL${seen}`;
        const openLinks = `FROM "partner_counterparty" "l" WHERE ${open}`;
        const qb = this.connection
            .getRepository(ctx, Partner)
            .manager.createQueryBuilder()
            .select('1')
            .from(this.groupedSql(!scope.all), 'p')
            .where('"p"."groupSize" >= 2');
        if (!scope.all) qb.setParameters({ similarOwners: scope.administratorIds });
        if (visible) qb.setParameters(visible.params);
        applyListFilter(config(visible), qb, args.filter ?? undefined);
        const counted = await qb.clone().select('count(*)', 'total').getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        const take = Math.min(clampTake(args.take ?? undefined), TAKE_CEILING);
        if (take === 0 || totalItems === 0) return { items: [], totalItems };
        const rows = await qb
            .select('"p"."id"', 'id')
            .addSelect('"p"."number"', 'number')
            .addSelect('"p"."name"', 'name')
            .addSelect('"p"."groupKey"', 'groupKey')
            .addSelect('"p"."groupSize"', 'groupSize')
            .addSelect('"p"."responsibleAdministratorId"', 'responsibleId')
            .addSelect(
                `(SELECT btrim(concat("a"."firstName", ' ', "a"."lastName")) FROM "administrator" "a"
                    WHERE "a"."id"::text = "p"."responsibleAdministratorId")`,
                'responsibleName',
            )
            .addSelect('"p"."createdAt"', 'createdAt')
            .addSelect(`(SELECT count(*) ${openLinks})`, 'counterpartyCount')
            .addSelect(partnerTaxIdsSql(open), 'taxIds')
            .addSelect(partnerGroupNamesSql(open), 'groupNames')
            .orderBy('"p"."groupKey" COLLATE "C"')
            .addOrderBy('length("p"."number")')
            .addOrderBy('"p"."number"')
            .addOrderBy('"p"."id"')
            .offset(clampSkip(args.skip ?? undefined))
            .limit(take)
            .getRawMany<Row>();
        return { items: rows.map(toDto), totalItems };
    }

    // The group is counted over the partners the caller's scope reaches, before any list filter.
    private groupedSql(owned: boolean): string {
        const owners = owned ? ' AND "x"."responsibleAdministratorId" IN (:...similarOwners)' : '';
        return `(SELECT "k".*, count(*) OVER (PARTITION BY "k"."groupKey") AS "groupSize"
            FROM (SELECT "x"."id", "x"."number", "x"."name", "x"."responsibleAdministratorId", "x"."createdAt",
                    ${similarNameKeySql('"x"."name"')} AS "groupKey"
                FROM "partner" "x" WHERE "x"."retiredIntoPartnerId" IS NULL AND "x"."status" = 'active'${owners}) "k"
            WHERE "k"."groupKey" <> '')`;
    }
}

function toDto(row: Row): SimilarNamePartnerDto {
    return {
        id: Number(row.id),
        number: row.number,
        name: row.name,
        groupKey: row.groupKey,
        groupSize: Number(row.groupSize),
        responsibleId: row.responsibleId,
        responsibleName: row.responsibleName ?? '',
        counterpartyCount: Number(row.counterpartyCount),
        taxIds: row.taxIds ?? [],
        groupNames: row.groupNames ?? [],
        createdAt: row.createdAt,
    };
}
