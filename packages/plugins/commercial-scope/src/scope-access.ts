import { Permission, RequestContext } from '@vendure/core';

import { ScopeError } from './scope-errors';
import { sliceByKey } from './slices/slice-registry';
import type { SliceDefinition } from './slices/slice-definition';
import type { CriterionNode } from './types';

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
