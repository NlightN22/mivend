import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CounterpartyService } from '@mivend/plugin-counterparty';
import { OrderVisibilityService } from '@mivend/plugin-erp-order';
import { PartnerScopeService } from '@mivend/plugin-partners';
import { partnerOwnerSql } from 'shared';

import type { SubjectType } from './types';

// An extra condition on the subject row with named parameters; null means the caller sees every row.
export interface Narrowing {
    sql: string;
    params: Record<string, unknown>;
}

const NOTHING: Narrowing = { sql: 'false', params: {} };

// The portal's own row visibility rules, applied to what the scope engine shows a caller.
@Injectable()
export class ScopeVisibility {
    constructor(
        private readonly counterparties: CounterpartyService,
        private readonly partners: PartnerScopeService,
        private readonly orders: OrderVisibilityService,
    ) {}

    // Products are catalogue data and are not narrowed.
    of(ctx: RequestContext, subject: SubjectType): Promise<Narrowing | null> {
        switch (subject) {
            case 'counterparty':
                return this.counterparty(ctx, 'c.id');
            case 'partner':
                return this.partner(ctx, 'p.id');
            case 'order':
                return this.orders.visibleOrderPredicate(ctx, 'o.id::text');
            case 'product':
                return Promise.resolve(null);
        }
    }

    async counterparty(ctx: RequestContext, idColumn: string): Promise<Narrowing | null> {
        const visible = await this.counterparties.visibleIdsSql(ctx, true);
        return visible
            ? { sql: `${idColumn}::text IN (${visible.sql})`, params: visible.params }
            : null;
    }

    async partner(ctx: RequestContext, idColumn: string): Promise<Narrowing | null> {
        const scope = await this.partners.resolve(ctx);
        if (scope.all) return null;
        if (scope.administratorIds.length === 0) return NOTHING;
        return {
            sql: `${partnerOwnerSql(idColumn)} = ANY(:scopeOwners)`,
            params: { scopeOwners: scope.administratorIds },
        };
    }
}

const NAMED = /(?<!:):(\.\.\.)?([A-Za-z_]\w*)/g;

// Appends the condition's parameters to `values` as `$n`; `:...name` spreads a list as TypeORM does.
export function bindNarrowing(narrowing: Narrowing, values: unknown[]): string {
    const bound = new Map<string, string>();
    const place = (value: unknown): string => {
        values.push(value);
        return `$${values.length}`;
    };
    return narrowing.sql.replace(NAMED, (all, spread: string | undefined, name: string) => {
        if (!(name in narrowing.params)) return all;
        let text = bound.get(name);
        if (text === undefined) {
            const value = narrowing.params[name];
            text = spread ? (value as unknown[]).map(place).join(', ') || 'NULL' : place(value);
            bound.set(name, text);
        }
        return text;
    });
}
