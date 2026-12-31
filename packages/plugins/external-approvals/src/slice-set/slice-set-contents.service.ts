import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { RequestContext } from '@vendure/core';
import { SliceSubjectSourcesService } from '@mivend/plugin-sales-planning';
import { ctxQueryBounded } from 'shared';
import type { ProductRuleFilter } from 'shared';

import { fit, ruleText } from './slice-set-rule-text';
import type { RuleNames } from './slice-set-rule-text';
import type { SliceSetMemberFact, SliceSetRuleFact } from './slice-set-body';

export const MAX_MEMBERS = 5000;
export const MAX_RULES = 1000;
const NAME_CEILING = 5_000;
const NO_NAME = 'Без названия';

interface MemberRow {
    subjectId: string;
    validFrom: string;
    validTo: string | null;
}
interface RuleRow {
    exclude: boolean;
    filter: ProductRuleFilter;
    validFrom: string;
    validTo: string | null;
}

const DATES = `to_char("validFrom", 'YYYY-MM-DD') AS "validFrom", to_char("validTo", 'YYYY-MM-DD') AS "validTo"`;

// What the approver sees: names of the members and the rules valid today, never ids; over the contract caps it fails.
@Injectable()
export class SliceSetContentsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly sources: SliceSubjectSourcesService,
    ) {}

    async members(
        ctx: RequestContext,
        setId: number,
        dimension: string,
    ): Promise<SliceSetMemberFact[]> {
        if (dimension === 'product') return [];
        const rows = await ctxQueryBounded<MemberRow>(
            this.connection,
            ctx,
            `SELECT "subjectId", ${DATES} FROM sales_slice_set_member
              WHERE "setId" = $1 AND "validFrom" <= current_date
                AND ("validTo" IS NULL OR "validTo" >= current_date)
              ORDER BY "validFrom", "subjectId"`,
            [setId],
            MAX_MEMBERS,
        );
        const names = await this.sources.names(
            ctx,
            dimension as Parameters<SliceSubjectSourcesService['names']>[1],
            rows.map(r => r.subjectId),
        );
        return rows.map(r => ({
            name: fit(names.get(r.subjectId) ?? '', 300, NO_NAME),
            validFrom: r.validFrom,
            validTo: r.validTo,
        }));
    }

    async rules(ctx: RequestContext, setId: number): Promise<SliceSetRuleFact[]> {
        const rows = await ctxQueryBounded<RuleRow>(
            this.connection,
            ctx,
            `SELECT exclude, filter, ${DATES} FROM sales_slice_set_rule
              WHERE "setId" = $1 AND "validFrom" <= current_date
                AND ("validTo" IS NULL OR "validTo" > current_date)
              ORDER BY "validFrom", id`,
            [setId],
            MAX_RULES,
        );
        const names = await this.ruleNames(ctx, rows);
        return rows.map(r => ({
            text: ruleText(r.exclude, r.filter, names),
            validFrom: r.validFrom,
            validTo: r.validTo,
        }));
    }

    private async ruleNames(ctx: RequestContext, rules: RuleRow[]): Promise<RuleNames> {
        const ids = (pick: (f: ProductRuleFilter) => number[] | undefined): number[] => [
            ...new Set(rules.flatMap(r => pick(r.filter) ?? [])),
        ];
        const read = async (sql: string, wanted: number[]): Promise<Map<number, string>> => {
            if (wanted.length === 0) return new Map();
            const rows = await ctxQueryBounded<{ id: number; name: string }>(
                this.connection,
                ctx,
                sql,
                [wanted],
                NAME_CEILING,
            );
            return new Map(rows.map(r => [r.id, r.name]));
        };
        const [collections, manufacturers, facetValues, products] = await Promise.all([
            read(
                `SELECT DISTINCT ON (c.id) c.id, t.name FROM collection c
                   JOIN collection_translation t ON t."baseId" = c.id
                  WHERE c.id = ANY($1) ORDER BY c.id, t."languageCode"`,
                ids(f => f.collectionIds),
            ),
            read(
                `SELECT id, name FROM manufacturer WHERE id = ANY($1) AND name IS NOT NULL ORDER BY id`,
                ids(f => f.manufacturerIds),
            ),
            read(
                `SELECT DISTINCT ON (v.id) v.id, ft.name || ' = ' || vt.name AS name FROM facet_value v
                   JOIN facet_value_translation vt ON vt."baseId" = v.id
                   JOIN facet_translation ft ON ft."baseId" = v."facetId" AND ft."languageCode" = vt."languageCode"
                  WHERE v.id = ANY($1) ORDER BY v.id, vt."languageCode"`,
                ids(f => f.properties?.flat()),
            ),
            read(
                `SELECT DISTINCT ON (p.id) p.id, t.name FROM product p
                   JOIN product_translation t ON t."baseId" = p.id
                  WHERE p.id = ANY($1) ORDER BY p.id, t."languageCode"`,
                ids(f => f.productIds),
            ),
        ]);
        return { collections, manufacturers, facetValues, products };
    }
}
