import { Injectable } from '@nestjs/common';
import { Product, RequestContext, TransactionalConnection } from '@vendure/core';
import { Contract, CounterpartyService, TradingPoint } from '@mivend/plugin-counterparty';
import { langSearchSql } from 'shared';
import { In } from 'typeorm';
import type { ObjectLiteral, SelectQueryBuilder } from 'typeorm';

import { OrderAnalyticsScopeService } from './order-analytics-scope.service';

export const ENTITY_FILTER_KINDS = [
    'CUSTOMER',
    'ORGANIZATION',
    'CONTRACT',
    'POINT_OF_SALE',
    'MANAGER',
    'COUNTERPARTY_MANAGER',
    'PRODUCT',
    'MANUFACTURER',
] as const;
export type EntityFilterKind = (typeof ENTITY_FILTER_KINDS)[number];

export interface NamedEntity {
    erpId: string;
    name: string;
}

const escapeLike = (text: string): string => text.replace(/[\\%_]/g, m => `\\${m}`);
const ilike = (column: string): string => `${column} ILIKE :like ESCAPE '\\'`;

// Fixed SQL per kind: the real names an exact lookup compares, the language-forgiving key, the display order.
interface NameColumns {
    exactSql: string;
    keySql: string;
    orderSql: string;
}

// Exact: whole name without case. Otherwise the language-forgiving key, best match first; empty text lists the first names.
function narrowByName<E extends ObjectLiteral>(
    qb: SelectQueryBuilder<E>,
    cols: NameColumns,
    text: string,
    exact: boolean,
): SelectQueryBuilder<E> {
    if (exact) {
        return qb.andWhere(cols.exactSql, { like: escapeLike(text) }).orderBy(cols.orderSql, 'ASC');
    }
    if (text === '') return qb.orderBy(cols.orderSql, 'ASC');
    const search = langSearchSql(cols.keySql, text);
    if (!search) return qb.andWhere('1 = 0');
    return qb
        .andWhere(search.where, search.params)
        .addSelect(search.rank, 'name_rank')
        .orderBy('name_rank', 'ASC')
        .addOrderBy(cols.orderSql, 'ASC');
}

const CUSTOMER: NameColumns = {
    exactSql: `(${ilike('c."shortName"')} OR ${ilike('c."legalName"')})`,
    keySql: 'c."searchKey"',
    orderSql: 'c."shortName"',
};
const POINT: NameColumns = {
    exactSql: ilike('t."name"'),
    keySql: 't."searchKey"',
    orderSql: 't."name"',
};
const CONTRACT: NameColumns = {
    exactSql: ilike('k."name"'),
    keySql: 'k."searchKey"',
    orderSql: 'k."name"',
};
const MANAGER: NameColumns = {
    exactSql: ilike('u."fullName"'),
    keySql: 'u."searchKey"',
    orderSql: 'u."fullName"',
};
const PRODUCT: NameColumns = {
    exactSql: ilike('t."name"'),
    keySql: 't."customFieldsSearchkey"',
    orderSql: 't."name"',
};

// Finds the entities a manager typed a name for, inside what the viewer may see; the analytics service only ever gets ERP ids.
@Injectable()
export class OrderAnalyticsEntityNamesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
        private readonly scope: OrderAnalyticsScopeService,
    ) {}

    async find(
        ctx: RequestContext,
        kind: EntityFilterKind,
        text: string,
        limit: number,
        exact = false,
    ): Promise<NamedEntity[]> {
        const term = text.trim();
        switch (kind) {
            case 'CUSTOMER':
                return this.customers(ctx, term, limit, exact);
            case 'CONTRACT':
                return this.contracts(ctx, term, limit, exact);
            case 'POINT_OF_SALE':
                return this.pointsOfSale(ctx, term, limit, exact);
            case 'MANAGER':
            case 'COUNTERPARTY_MANAGER':
                return this.managers(ctx, term, limit, exact);
            case 'ORGANIZATION':
                return this.byName(
                    ctx,
                    'OrganizationRequisites',
                    {
                        exactSql: ilike('e."legalName"'),
                        keySql: 'e."searchKey"',
                        orderSql: 'e."legalName"',
                    },
                    ['erpId', 'legalName'],
                    [term, limit, exact],
                );
            case 'MANUFACTURER':
                return this.byName(
                    ctx,
                    'Manufacturer',
                    { exactSql: ilike('e."name"'), keySql: 'e."searchKey"', orderSql: 'e."name"' },
                    ['externalId', 'name'],
                    [term, limit, exact],
                );
            case 'PRODUCT':
                return this.products(ctx, term, limit, exact);
        }
    }

    // One query for whole brand names (case-insensitive equality), each name as the real manufacturer name.
    async findManufacturersByExactNames(
        ctx: RequestContext,
        names: string[],
        limit: number,
    ): Promise<NamedEntity[]> {
        const lower = names.map(n => n.trim().toLowerCase()).filter(Boolean);
        if (lower.length === 0) return [];
        const rows = (await this.connection
            .getRepository(ctx, 'Manufacturer' as never)
            .createQueryBuilder('e')
            .where('LOWER(e."name") IN (:...lower)', { lower })
            .orderBy('e."name"')
            .limit(limit)
            .getMany()) as unknown as Array<Record<string, string | null>>;
        return rows
            .filter(r => r.externalId && r.name)
            .map(r => ({ erpId: r.externalId as string, name: r.name as string }));
    }

    private async customers(
        ctx: RequestContext,
        term: string,
        limit: number,
        exact: boolean,
    ): Promise<NamedEntity[]> {
        const qb = await this.counterparties.visibleFilteredQb(ctx, {}, true);
        qb.andWhere("c.erpId IS NOT NULL AND c.erpId <> ''");
        const rows = await narrowByName(qb, CUSTOMER, term, exact).limit(limit).getMany();
        return rows.map(c => ({ erpId: c.erpId as string, name: c.shortName || c.legalName }));
    }

    private async pointsOfSale(
        ctx: RequestContext,
        term: string,
        limit: number,
        exact: boolean,
    ): Promise<NamedEntity[]> {
        const qb = this.connection.getRepository(ctx, TradingPoint).createQueryBuilder('t');
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        if (visible) qb.andWhere(`t.counterpartyId IN (${visible.sql})`, visible.params);
        const rows = await narrowByName(qb, POINT, term, exact).limit(limit).getMany();
        return rows.map(t => ({ erpId: t.erpId, name: t.name }));
    }

    private async contracts(
        ctx: RequestContext,
        term: string,
        limit: number,
        exact: boolean,
    ): Promise<NamedEntity[]> {
        const qb = this.connection.getRepository(ctx, Contract).createQueryBuilder('k');
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        if (visible) qb.andWhere(`k.counterpartyId IN (${visible.sql})`, visible.params);
        const rows = await narrowByName(qb, CONTRACT, term, exact).limit(limit).getMany();
        return rows.flatMap(k => (k.erpId ? [{ erpId: k.erpId, name: k.name as string }] : []));
    }

    private async managers(
        ctx: RequestContext,
        term: string,
        limit: number,
        exact: boolean,
    ): Promise<NamedEntity[]> {
        const visible = await this.scope.visibleManagerErpIds(ctx);
        if (visible && visible.length === 0) return [];
        const qb = this.connection.getRepository(ctx, 'ErpUser').createQueryBuilder('u');
        if (visible) qb.andWhere({ erpId: In(visible) });
        const rows = (await narrowByName(qb, MANAGER, term, exact)
            .andWhere('u."fullName" IS NOT NULL')
            .limit(limit)
            .getMany()) as Array<Record<string, string>>;
        return rows.map(u => ({ erpId: u.erpId, name: u.fullName }));
    }

    private async products(
        ctx: RequestContext,
        term: string,
        limit: number,
        exact: boolean,
    ): Promise<NamedEntity[]> {
        const qb = this.connection
            .getRepository(ctx, Product)
            .createQueryBuilder('p')
            .innerJoin('p.translations', 't')
            .select('t."name"', 'name')
            .addSelect('p.customFields.externalId', 'erpId')
            .where('p.deletedAt IS NULL')
            .andWhere("p.customFields.externalId IS NOT NULL AND p.customFields.externalId <> ''");
        const rows = await narrowByName(qb, PRODUCT, term, exact)
            .limit(limit)
            .getRawMany<{ name: string | null; erpId: string }>();
        return rows.map(r => ({ erpId: r.erpId, name: r.name ?? '' }));
    }

    private async byName(
        ctx: RequestContext,
        entity: string,
        cols: NameColumns,
        [idField, nameField]: [string, string],
        [term, limit, exact]: [string, number, boolean],
    ): Promise<NamedEntity[]> {
        const qb = this.connection.getRepository(ctx, entity as never).createQueryBuilder('e');
        const rows = (await narrowByName(qb, cols, term, exact)
            .limit(limit)
            .getMany()) as unknown as Array<Record<string, string | null>>;
        return rows
            .filter(r => r[idField] && r[nameField])
            .map(r => ({ erpId: r[idField] as string, name: r[nameField] as string }));
    }
}
