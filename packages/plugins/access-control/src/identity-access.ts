import { Permission, RequestContext } from '@vendure/core';

import { CustomPermission } from './custom-permission';

// Who may learn which client or partner a figure belongs to; everyone else works with attributes and counts.
export const seesClientNames = (ctx: RequestContext): boolean =>
    ctx.userHasPermissions([CustomPermission.ReadCounterparty.Permission, Permission.ReadCustomer]);

export const seesPartners = (ctx: RequestContext): boolean =>
    ctx.userHasPermissions([CustomPermission.ReadPartners.Permission]);
