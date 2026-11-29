import { Injectable } from '@nestjs/common';
import { Administrator, RequestContext, TransactionalConnection } from '@vendure/core';
import { Department } from '@mivend/plugin-access-control';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { getManyBounded } from 'shared';
import { In } from 'typeorm';

import { SalesPlan } from './entities/sales-plan.entity';
import type { PlanLineKind } from './types';

const NAME_CHUNK = 1_000;

const chunks = <T>(items: readonly T[]): T[][] => {
    const parts: T[][] = [];
    for (let i = 0; i < items.length; i += NAME_CHUNK) parts.push(items.slice(i, i + NAME_CHUNK));
    return parts;
};

export interface SubjectRef {
    kind: PlanLineKind;
    subjectId: string;
}

// Display names for the ERP ids a plan carries; a customer outside the caller's counterparty scope stays unnamed.
@Injectable()
export class SalesPlanNamesService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly counterparties: CounterpartyService,
    ) {}

    async departments(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        for (const part of chunks([...new Set(erpIds)])) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Department)
                    .createQueryBuilder('d')
                    .where('d.erpId IN (:...part)', { part }),
                NAME_CHUNK,
            );
            for (const row of rows) result.set(row.erpId, row.name);
        }
        return result;
    }

    async administratorsById(
        ctx: RequestContext,
        ids: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        const unique = [...new Set(ids)];
        for (const part of chunks(unique)) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Administrator)
                    .createQueryBuilder('a')
                    .where({ id: In(part) }),
                NAME_CHUNK,
            );
            for (const row of rows) result.set(String(row.id), fullName(row));
        }
        return result;
    }

    async subjects(ctx: RequestContext, refs: readonly SubjectRef[]): Promise<Map<string, string>> {
        const by = (kind: PlanLineKind): string[] =>
            refs.filter(ref => ref.kind === kind).map(ref => ref.subjectId);
        const names = new Map<string, string>();
        const put = (kind: PlanLineKind, id: string, name: string | null | undefined): void => {
            if (name) names.set(subjectKey(kind, id), name);
        };
        for (const [id, name] of await this.departments(ctx, by('department'))) {
            put('department', id, name);
        }
        const people = await this.managers(ctx, [...by('head'), ...by('manager')]);
        for (const [id, name] of people) {
            put('head', id, name);
            put('manager', id, name);
        }
        for (const [id, name] of await this.customers(ctx, by('customer')))
            put('customer', id, name);
        for (const [id, name] of await this.brands(ctx, by('brand'))) put('brand', id, name);
        return names;
    }

    private async managers(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        for (const part of chunks([...new Set(erpIds)])) {
            const rows = await getManyBounded(
                this.connection
                    .getRepository(ctx, Administrator)
                    .createQueryBuilder('a')
                    .where('a.customFields.erpId IN (:...part)', { part }),
                NAME_CHUNK,
            );
            for (const row of rows) {
                const erpId = (row.customFields as { erpId?: string | null }).erpId;
                if (erpId) result.set(erpId, fullName(row));
            }
        }
        return result;
    }

    private async customers(
        ctx: RequestContext,
        erpIds: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        for (const part of chunks([...new Set(erpIds)])) {
            const qb = (await this.counterparties.visibleFilteredQb(ctx, {})).andWhere(
                'c.erpId IN (:...part)',
                { part },
            );
            for (const row of await getManyBounded(qb, NAME_CHUNK)) {
                result.set(row.erpId, row.shortName);
            }
        }
        return result;
    }

    private async brands(
        ctx: RequestContext,
        ids: readonly string[],
    ): Promise<Map<string, string>> {
        const result = new Map<string, string>();
        const repo = this.connection.getRepository(ctx, SalesPlan);
        for (const part of chunks([...new Set(ids)])) {
            const rows: Array<{ externalId: string; name: string | null }> = await repo.query(
                'SELECT "externalId", "name" FROM "manufacturer" WHERE "externalId" = ANY($1) LIMIT $2',
                [part, NAME_CHUNK],
            );
            for (const row of rows) if (row.name) result.set(row.externalId, row.name);
        }
        return result;
    }
}

export const subjectKey = (kind: PlanLineKind, id: string): string => `${kind}:${id}`;

const fullName = (admin: Administrator): string =>
    [admin.firstName, admin.lastName].filter(Boolean).join(' ');
