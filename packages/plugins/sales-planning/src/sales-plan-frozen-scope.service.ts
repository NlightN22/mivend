import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { Territory } from '@mivend/plugin-territories';

import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import { readsWholePlan } from './line-scope';
import { SalesPlanLinesService } from './sales-plan-lines.service';
import { SalesPlanScopeService, accessOf } from './sales-plan-scope.service';

export interface FrozenView {
    territoryType: 'primary' | 'product';
    // Customer ERP ids the caller may see in the frozen composition.
    customers: string[];
    members: string[];
    customerLines: SalesPlanLine[];
}

export interface VisibleNames {
    // The name, or NULL for a customer outside the caller's counterparty visibility.
    name: string;
    id: string;
    group: string;
    params: Record<string, unknown>;
}

// Who may see which customers of a frozen composition: those of the visible lines; whole-plan readers every member.
@Injectable()
export class SalesPlanFrozenScopeService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly lines: SalesPlanLinesService,
        private readonly scopes: SalesPlanScopeService,
        private readonly counterparties: CounterpartyService,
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
        const customerLines = shown.filter(line => line.kind === 'customer');
        const whole = readsWholePlan(accessOf(await this.scopes.resolve(ctx), plan));
        return {
            territoryType: territory.type === 'product' ? 'product' : 'primary',
            customers: [
                ...new Set([...(whole ? members : []), ...customerLines.map(l => l.subjectId)]),
            ],
            members,
            customerLines,
        };
    }

    // Name SQL over the counterparty alias "m", gated so that filters and sort cannot reveal a hidden name.
    async names(ctx: RequestContext): Promise<VisibleNames> {
        const visible = await this.counterparties.visibleIdsSql(ctx);
        const gate = (column: string): string =>
            visible
                ? `CASE WHEN CAST("m"."id" AS text) IN (${visible.sql}) THEN ${column} END`
                : column;
        return {
            name: gate('"m"."shortName"'),
            id: gate('"m"."id"'),
            group: gate(`NULLIF("m"."erpGroupLabel", '')`),
            params: visible?.params ?? {},
        };
    }
}
