import { ForbiddenError, RequestContext } from '@vendure/core';
import { seesPartners } from '@mivend/plugin-access-control';

// Agreements, settlements and participations name a partner and its figures.
export function assertSeesPartners(ctx: RequestContext): void {
    if (!seesPartners(ctx)) throw new ForbiddenError();
}
