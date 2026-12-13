import { Injectable } from '@nestjs/common';
import { ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { Partner, PartnerScopeService } from '@mivend/plugin-partners';
import { getManyBounded, partnerOwnerSql } from 'shared';

const CHUNK = 1_000;

export interface PartnerRef {
    uuid: string;
    number: string;
    name: string;
}

const chunks = <T>(items: readonly T[]): T[][] => {
    const parts: T[][] = [];
    for (let i = 0; i < items.length; i += CHUNK) parts.push(items.slice(i, i + CHUNK));
    return parts;
};

// A partner reaches a plan only through the caller's partner scope: its effective account owner is the caller or below, or the whole company.
@Injectable()
export class SalesPlanPartnerAccessService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: PartnerScopeService,
    ) {}

    // Partners of the uuids the caller may see; an unknown or invisible uuid is absent.
    async visible(ctx: RequestContext, uuids: readonly string[]): Promise<PartnerRef[]> {
        const scope = await this.scopes.resolve(ctx);
        if (!scope.all && scope.administratorIds.length === 0) return [];
        const found: PartnerRef[] = [];
        for (const part of chunks([...new Set(uuids)])) {
            const qb = this.connection
                .getRepository(ctx, Partner)
                .createQueryBuilder('p')
                .where('p.uuid IN (:...part)', { part });
            if (!scope.all) {
                qb.andWhere(`${partnerOwnerSql('"p"."id"')} IN (:...scopeIds)`, {
                    scopeIds: scope.administratorIds,
                });
            }
            for (const row of await getManyBounded(qb, part.length)) {
                found.push({ uuid: row.uuid, number: row.number, name: row.name });
            }
        }
        return found;
    }

    async assertVisible(ctx: RequestContext, uuids: readonly string[]): Promise<void> {
        const wanted = new Set(uuids);
        if (wanted.size === 0) return;
        if ((await this.visible(ctx, [...wanted])).length !== wanted.size)
            throw new ForbiddenError();
    }

    async names(ctx: RequestContext, uuids: readonly string[]): Promise<Map<string, string>> {
        return new Map((await this.visible(ctx, uuids)).map(p => [p.uuid, p.name]));
    }

    // SQL over a partner alias: true when the caller may see it; params to merge into the query.
    async visibleSql(
        ctx: RequestContext,
        alias: string,
    ): Promise<{ sql: string; params: Record<string, unknown> } | null> {
        const scope = await this.scopes.resolve(ctx);
        if (scope.all) return null;
        return {
            sql: scope.administratorIds.length
                ? `${partnerOwnerSql(`${alias}."id"`)} = ANY(:partnerScopeIds)`
                : 'false',
            params: { partnerScopeIds: scope.administratorIds },
        };
    }
}
