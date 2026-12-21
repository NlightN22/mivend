import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import {
    RebateFactPort,
    type RebateGoodsCondition,
    type RebateScopeDescription,
    type RebateScopeOwner,
    type RebateTurnoverFilter,
    type RebateTurnoverFilterProvider,
} from '@mivend/plugin-rebate';
import { categoryErpIdFromSlug, ctxQuery } from 'shared';

import { goodsConditions, type GoodsCondition, type GoodsList } from './goods-conditions';
import { participantRules } from './rebate-participant-rules';
import { ScopeSavedEvaluationService } from './scope-saved-evaluation.service';
import { ScopeSaveService } from './scope-save.service';
import { loadScopeByOwner, type StoredScope } from './scope-store';

const MAX_LINKS = 1000;
const MAX_IDS = 10_000;

type Goods = Pick<RebateTurnoverFilter, 'include' | 'exclude'> | 'nothing';
interface Mapped {
    id: string;
    erp: string | null;
}

const ERP_IDS: Record<GoodsList, string> = {
    productIds: `SELECT id::text AS id, "customFieldsExternalid" AS erp FROM product WHERE id::text = ANY($1)`,
    manufacturerIds: `SELECT id::text AS id, "externalId" AS erp FROM manufacturer WHERE id::text = ANY($1)`,
    productCategoryIds: `SELECT "baseId"::text AS id, slug AS erp FROM collection_translation WHERE "baseId"::text = ANY($1)`,
};

// Turns the saved scopes of a rebate document into a turnover filter; whatever cannot be said exactly is unknown.
@Injectable()
export class RebateTurnoverFilterAdapter
    implements RebateTurnoverFilterProvider, OnApplicationBootstrap
{
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: ScopeSavedEvaluationService,
        private readonly port: RebateFactPort,
        private readonly saver?: ScopeSaveService,
    ) {}

    async copy(ctx: RequestContext, fromUuid: string, toUuid: string): Promise<void> {
        for (const purpose of ['goods', 'counterparties']) {
            const owner = { ownerType: 'rebate-agreement', ownerUuid: fromUuid, purpose };
            const source = await loadScopeByOwner(this.connection, ctx, owner);
            if (!source) continue;
            if (!this.saver) throw new Error('Scope conditions cannot be copied');
            await this.saver.copy(ctx, source, { ...owner, ownerUuid: toUuid });
        }
    }

    onApplicationBootstrap(): void {
        this.port.registerFilter(this);
    }

    async filter(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid: string,
    ): Promise<RebateTurnoverFilter | 'outside' | null> {
        const all: RebateTurnoverFilter = { counterpartyIds: null, include: [], exclude: [] };
        if (owner.kind === 'program') {
            const verdict = await this.participation(ctx, owner.uuid, partnerUuid);
            if (verdict === 'not_matched') return 'outside';
            return verdict === 'matched' ? all : null;
        }
        const load = (purpose: string): Promise<StoredScope | null> =>
            loadScopeByOwner(this.connection, ctx, {
                ownerType: 'rebate-agreement',
                ownerUuid: owner.uuid,
                purpose,
            });
        const counterparties = await load('counterparties');
        if (counterparties) {
            const ids = await this.matching(ctx, counterparties, partnerUuid);
            if (!ids) return null;
            all.counterpartyIds = ids;
        }
        const goods = await load('goods');
        if (!goods) return all;
        const lines = await this.goods(ctx, goods);
        if (!lines) return null;
        return lines === 'nothing' ? { ...all, counterpartyIds: [] } : { ...all, ...lines };
    }

    async describe(
        ctx: RequestContext,
        owner: RebateScopeOwner,
        partnerUuid?: string,
    ): Promise<RebateScopeDescription> {
        const load = (ownerType: string, purpose: string): Promise<StoredScope | null> =>
            loadScopeByOwner(this.connection, ctx, { ownerType, ownerUuid: owner.uuid, purpose });
        if (owner.kind === 'program') {
            const rules = await load('rebate-program', 'main');
            const participants = rules && (await participantRules(this.connection, ctx, rules));
            return { goods: null, counterparties: null, participants };
        }
        const goodsScope = await load('rebate-agreement', 'goods');
        const goods = goodsScope && (await this.goods(ctx, goodsScope));
        const scope = await load('rebate-agreement', 'counterparties');
        const ids = scope && partnerUuid ? await this.matching(ctx, scope, partnerUuid) : null;
        return {
            goods: goods === 'nothing' ? null : goods,
            counterparties: scope && {
                id: scope.uuid,
                version: scope.version,
                count: ids?.length ?? null,
            },
            participants: null,
        };
    }

    private async participation(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<'matched' | 'not_matched' | 'unknown'> {
        const scope = await loadScopeByOwner(this.connection, ctx, {
            ownerType: 'rebate-program',
            ownerUuid: programUuid,
            purpose: 'main',
        });
        const [partner] = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT id FROM partner WHERE uuid = $1`,
            [partnerUuid],
        );
        if (!scope || !partner) return 'unknown';
        const answer = await this.scopes.evaluate(ctx, scope.uuid, [Number(partner.id)]);
        return answer.subjects[0]?.result ?? 'unknown';
    }

    private async matching(
        ctx: RequestContext,
        scope: StoredScope,
        partnerUuid: string,
    ): Promise<number[] | null> {
        const links = await ctxQuery<Array<{ id: number }>>(
            this.connection,
            ctx,
            `SELECT DISTINCT pc."counterpartyId" AS id FROM partner_counterparty pc
               JOIN partner p ON p.id = pc."partnerId" WHERE p.uuid = $1 LIMIT ${MAX_LINKS + 1}`,
            [partnerUuid],
        );
        if (links.length > MAX_LINKS) return null;
        const answer = await this.scopes.evaluate(
            ctx,
            scope.uuid,
            links.map(l => Number(l.id)),
        );
        if (answer.subjects.some(s => s.result === 'unknown')) return null;
        return answer.subjects.filter(s => s.result === 'matched').map(s => s.subjectId);
    }

    private async goods(ctx: RequestContext, scope: StoredScope): Promise<Goods | null> {
        if (scope.mode === 'frozen') {
            const members = await ctxQuery<Array<{ id: number }>>(
                this.connection,
                ctx,
                `SELECT "subjectId" AS id FROM scope_frozen_member WHERE "scopeId" = $1 LIMIT ${MAX_IDS + 1}`,
                [scope.id],
            );
            if (members.length === 0) return 'nothing';
            if (members.length > MAX_IDS) return null;
            const only = await this.erpCondition(ctx, {
                productIds: members.map(m => String(m.id)),
            });
            return only && { include: [only], exclude: [] };
        }
        const local = goodsConditions(scope.tree);
        if (!local) return null;
        const include: RebateGoodsCondition[] = [];
        const exclude: RebateGoodsCondition[] = [];
        for (const [from, to] of [
            [local.include, include],
            [local.exclude, exclude],
        ] as const) {
            for (const condition of from) {
                const mapped = await this.erpCondition(ctx, condition);
                if (!mapped) return null;
                to.push(mapped);
            }
        }
        return { include, exclude };
    }

    // A value without an ERP id would silently narrow or widen the filter, so it makes the answer unknown.
    private async erpCondition(
        ctx: RequestContext,
        condition: GoodsCondition,
    ): Promise<RebateGoodsCondition | null> {
        const result: RebateGoodsCondition = {};
        for (const [list, ids] of Object.entries(condition) as Array<[GoodsList, string[]]>) {
            const rows = await ctxQuery<Mapped[]>(this.connection, ctx, ERP_IDS[list], [ids]);
            const known = new Map<string, string>();
            for (const row of rows) {
                const erp =
                    list === 'productCategoryIds' ? categoryErpIdFromSlug(row.erp ?? '') : row.erp;
                if (erp) known.set(row.id, erp);
            }
            if (ids.some(id => !known.has(id))) return null;
            result[list] = ids.map(id => known.get(id) as string);
        }
        return result;
    }
}
