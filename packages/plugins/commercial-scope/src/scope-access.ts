import { Permission, RequestContext } from '@vendure/core';
import { seesPartners } from '@mivend/plugin-access-control';

import { ScopeError } from './scope-errors';
import { sliceByKey } from './slices/slice-registry';
import type { SliceDefinition } from './slices/slice-definition';
import type { CriterionNode, SubjectType } from './types';

// A slice with its own permission is usable only by callers who hold it; saved scopes evaluate as the system.
export const callerMayUse =
    (ctx: RequestContext) =>
    (def: SliceDefinition): boolean =>
        !def.access || ctx.userHasPermissions([def.access as Permission]);

// Reading a saved scope shows its criteria, so it needs the same slice permissions as writing one.
export function assertMayUseTree(ctx: RequestContext, criteria: readonly CriterionNode[]): void {
    const may = callerMayUse(ctx);
    for (const criterion of criteria) {
        const def = sliceByKey(criterion.sliceKey);
        if (def && !may(def)) throw new ScopeError('slicePermission', criterion.sliceKey);
    }
}

// Without it a caller gets counts only: no names, no sample, no check of one record.
export function seesSubjects(ctx: RequestContext, subject: SubjectType): boolean {
    switch (subject) {
        case 'counterparty':
            return ctx.userHasPermissions(['ReadCounterparty' as Permission]);
        case 'partner':
            return seesPartners(ctx);
        case 'order':
            return ctx.userHasPermissions(['ReadOrder' as Permission]);
        case 'product':
            return true;
    }
}

export function assertSeesSubjects(ctx: RequestContext, subject: SubjectType): void {
    if (!seesSubjects(ctx, subject)) throw new ScopeError('identityPermission');
}
