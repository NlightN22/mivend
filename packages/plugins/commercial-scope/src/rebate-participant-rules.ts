import type { RequestContext } from '@vendure/core';
import type { RebateParticipantRules, RebateRuleCriterion } from '@mivend/plugin-rebate';
import { ctxQuery } from 'shared';

import type { Connection } from './scope-db';
import type { StoredScope } from './scope-store';
import { ALL_SLICE_KEY, type CriterionNode, type GroupNode } from './types';

const NAMES: Record<string, string> = {
    'partner.member': `SELECT id::text AS id, name FROM partner WHERE id::text = ANY($1)`,
    'partner.group': `SELECT "erpId" AS id, name FROM counterparty_group_erp WHERE "erpId" = ANY($1)`,
};

const listOf = (value: unknown): string[] =>
    (Array.isArray(value) ? value : value === null || value === undefined ? [] : [value]).map(
        String,
    );

const matchOf = (operator: 'AND' | 'OR'): 'all' | 'any' => (operator === 'AND' ? 'all' : 'any');

const excluded = (node: GroupNode): CriterionNode[] => [
    ...node.criteria.filter(c => c.exclude),
    ...node.groups.flatMap(excluded),
];

// The participant conditions with names instead of ids; null when a value has no name to show.
export async function participantRules(
    connection: Connection,
    ctx: RequestContext,
    scope: StoredScope,
): Promise<RebateParticipantRules | null> {
    const { tree } = scope;
    let unnamed = false;
    const named = async (c: CriterionNode, exclude: boolean): Promise<RebateRuleCriterion> => {
        const ids = c.sliceKey === ALL_SLICE_KEY ? [] : listOf(c.value);
        const sql = NAMES[c.sliceKey];
        let values = ids;
        if (sql && ids.length) {
            const rows = await ctxQuery<Array<{ id: string; name: string | null }>>(
                connection,
                ctx,
                sql,
                [ids],
            );
            const known = new Map(rows.map(r => [r.id, r.name]));
            if (ids.some(id => !known.get(id))) unnamed = true;
            values = ids.map(id => known.get(id) ?? '');
        }
        return { sliceKey: c.sliceKey, operator: c.operator, values, exclude };
    };
    const all = (list: CriterionNode[], exclude: boolean): Promise<RebateRuleCriterion[]> =>
        Promise.all(list.map(c => named(c, exclude)));
    const criteria = [
        ...(await all(
            tree.criteria.filter(c => !c.exclude),
            false,
        )),
        // An exclusion wins wherever it sits, so all of them are listed at the top.
        ...(await all(excluded(tree), true)),
    ];
    const groups = [];
    for (const group of tree.groups) {
        const own = group.criteria.filter(c => !c.exclude);
        if (own.length)
            groups.push({ match: matchOf(group.operator), criteria: await all(own, false) });
    }
    return unnamed ? null : { match: matchOf(tree.operator), criteria, groups };
}
