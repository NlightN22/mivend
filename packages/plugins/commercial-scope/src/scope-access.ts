import { Permission, RequestContext } from '@vendure/core';

import type { SliceDefinition } from './slices/slice-definition';

// A slice with its own permission is usable only by callers who hold it; saved scopes evaluate as the system.
export const callerMayUse =
    (ctx: RequestContext) =>
    (def: SliceDefinition): boolean =>
        !def.access || ctx.userHasPermissions([def.access as Permission]);
