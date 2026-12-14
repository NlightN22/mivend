import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ctxQuery, withAggregateLock } from 'shared';

// The scope of special terms changes only while its initiator holds it as a draft; a filed document is closed.
@Injectable()
export class DocumentScopeOwnerService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
    ) {}

    withDraftLock<T>(
        ctx: RequestContext,
        uuid: string,
        work: (txCtx: RequestContext, editable: boolean) => Promise<T>,
    ): Promise<T> {
        return withAggregateLock(this.connection, ctx, `discount-grant-draft:${uuid}`, async tx => {
            const [row] = await ctxQuery<Array<{ status: string; initiator: string | null }>>(
                this.connection,
                tx,
                `SELECT status, "initiatorAdministratorId" AS initiator
                   FROM discount_grant_request WHERE uuid::text = $1`,
                [uuid],
            );
            const actor = await this.accessScope.getActorAdministrator(tx);
            const editable =
                row?.status === 'draft' && !!actor && row.initiator === String(actor.id);
            return work(tx, editable);
        });
    }
}
