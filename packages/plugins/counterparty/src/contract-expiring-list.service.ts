import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import {
    clampSkip,
    clampTake,
    getPageAndCount,
    localIsoDay,
    type ListFilter,
    type ListSort,
} from 'shared';
import type { SelectQueryBuilder } from 'typeorm';

import {
    EXPIRING_ALIAS,
    applyExpiringFilter,
    applyExpiringSort,
} from './contract-expiring-list-query';
import { ContractSettingsService } from './contract-settings.service';
import { addDays, contractStatus } from './contract-term';
import { applyCounterpartyVisibilityScope } from './counterparty-visibility';
import { Contract } from './entities/contract.entity';
import { Counterparty } from './entities/counterparty.entity';

export interface ExpiringListOptions {
    take?: number;
    skip?: number;
    filter?: ListFilter;
    sort?: ListSort;
}

export interface ExpiringContractView {
    id: string;
    uuid: string;
    number: string;
    name: string | null;
    counterpartyId: string;
    counterpartyName: string | null;
    organizationId: string;
    contractType: string;
    validFrom: string | null;
    validTo: string;
    status: string;
}

export interface ExpiringContractPage {
    items: ExpiringContractView[];
    totalItems: number;
}

const MAX_WITHIN_DAYS = 3650;

// Live contracts whose term ends within N days (or already ended), of counterparties the caller may see.
@Injectable()
export class ContractExpiringListService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly settings: ContractSettingsService,
    ) {}

    async list(
        ctx: RequestContext,
        withinDays: number | null | undefined,
        options: ExpiringListOptions,
    ): Promise<ExpiringContractPage> {
        const expiringDays = await this.settings.expiringDays(ctx);
        const days = withinDays ?? expiringDays;
        if (!Number.isInteger(days) || days < 0 || days > MAX_WITHIN_DAYS) {
            throw new UserInputError(
                `withinDays must be a whole number from 0 to ${MAX_WITHIN_DAYS}`,
            );
        }
        const today = localIsoDay();
        const qb = await this.baseQuery(ctx, addDays(today, days));
        applyExpiringFilter(qb, options.filter);
        applyExpiringSort(qb, options.sort);
        const page = await getPageAndCount(qb, clampTake(options.take), clampSkip(options.skip));
        const names = await this.names(ctx, page.items);
        return {
            totalItems: page.totalItems,
            items: page.items.map(k => ({
                id: String(k.id),
                uuid: k.uuid,
                number: k.number,
                name: k.name,
                counterpartyId: k.counterpartyId,
                counterpartyName: names.get(k.counterpartyId) ?? null,
                organizationId: k.organizationId,
                contractType: k.contractType,
                validFrom: k.validFrom,
                validTo: String(k.validTo),
                status: contractStatus(k, today, expiringDays),
            })),
        };
    }

    // Ids of the live contracts in the list's scope that match the filter, ascending, at most `limit`.
    async matchingIds(
        ctx: RequestContext,
        withinDays: number,
        filter: ListFilter | undefined,
        limit: number,
    ): Promise<string[]> {
        const qb = await this.baseQuery(ctx, addDays(localIsoDay(), withinDays));
        applyExpiringFilter(qb, filter);
        const rows = await qb
            .select(`${EXPIRING_ALIAS}.id`, 'id')
            .orderBy(`${EXPIRING_ALIAS}.id`, 'ASC')
            .limit(limit)
            .getRawMany<{ id: number | string }>();
        return rows.map(r => String(r.id));
    }

    private async baseQuery(
        ctx: RequestContext,
        horizon: string,
    ): Promise<SelectQueryBuilder<Contract>> {
        const visible = this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select('c.id::text');
        await applyCounterpartyVisibilityScope(this.accessScope, ctx, visible, true);
        return this.connection
            .getRepository(ctx, Contract)
            .createQueryBuilder(EXPIRING_ALIAS)
            .where(`${EXPIRING_ALIAS}."isActive" = true`)
            .andWhere(`${EXPIRING_ALIAS}."finishedOn" IS NULL`)
            .andWhere(`${EXPIRING_ALIAS}."validTo" IS NOT NULL`)
            .andWhere(`${EXPIRING_ALIAS}."validTo" <= :horizon`, { horizon })
            .andWhere(`${EXPIRING_ALIAS}."counterpartyId" IN (${visible.getQuery()})`)
            .setParameters(visible.getParameters());
    }

    private async names(ctx: RequestContext, rows: Contract[]): Promise<Map<string, string>> {
        const ids = [...new Set(rows.map(r => r.counterpartyId))];
        if (ids.length === 0) return new Map();
        const found = await this.connection
            .getRepository(ctx, Counterparty)
            .createQueryBuilder('c')
            .select([
                'c.id::text AS id',
                `COALESCE(NULLIF(c."shortName", ''), c."legalName") AS name`,
            ])
            .where('c.id::text IN (:...ids)', { ids })
            .limit(ids.length)
            .getRawMany<{ id: string; name: string }>();
        return new Map(found.map(f => [f.id, f.name]));
    }
}
