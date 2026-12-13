import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Territory } from '@mivend/plugin-territories';

import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import { readsWholePlan } from './line-scope';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanPartnerAccessService } from './sales-plan-partner-access.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';

export interface FrozenView {
    territoryType: 'primary' | 'product';
    // Partner uuids the caller may see in the frozen composition.
    partners: string[];
    members: string[];
    partnerLines: SalesPlanLine[];
}

export interface VisibleNames {
    // The name, or NULL for a partner outside the caller's partner scope.
    name: string;
    id: string;
    number: string;
    params: Record<string, unknown>;
}

// Who may see which partners of a frozen composition: those of the visible lines; whole-plan readers every member.
@Injectable()
export class SalesPlanFrozenScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly scopes: SalesPlanScopeService,
        private readonly partnerAccess: SalesPlanPartnerAccessService,
    ) {}

    // Null for an invisible version and for a version without a frozen territory composition.
    async view(ctx: RequestContext, versionId: number): Promise<FrozenView | null> {
        const visible = await this.lines.visibleLines(ctx, versionId);
        if (!visible) return null;
        const { version, plan, shown } = visible;
        const snapshot = version.snapshot;
        if (plan.territoryId === null || !snapshot?.territory) return null;
        const territory = await this.connection
            .getRepository(ctx, Territory)
            .findOneBy({ id: plan.territoryId });
        if (!territory) return null;
        const members = snapshot.members ?? [];
        const partnerLines = shown.filter(line => line.kind === 'partner');
        const whole = readsWholePlan(accessOf(await this.scopes.resolve(ctx), plan));
        return {
            territoryType: territory.type === 'product' ? 'product' : 'primary',
            partners: [
                ...new Set([...(whole ? members : []), ...partnerLines.map(l => l.subjectId)]),
            ],
            members,
            partnerLines,
        };
    }

    // Name SQL over the partner alias "m", gated so that filters and sort cannot reveal a hidden name.
    async names(ctx: RequestContext): Promise<VisibleNames> {
        const visible = await this.partnerAccess.visibleSql(ctx, '"m"');
        const gate = (column: string): string =>
            visible ? `CASE WHEN ${visible.sql} THEN ${column} END` : column;
        return {
            name: gate('"m"."name"'),
            id: gate('"m"."id"'),
            number: gate('"m"."number"'),
            params: visible?.params ?? {},
        };
    }
}
