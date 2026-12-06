import { Injectable } from '@nestjs/common';
import {
    AdministratorService,
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { NumberingService } from '@mivend/plugin-numbering';
import { withAggregateLock } from 'shared';

import { SalesSliceSet } from './entities/sales-slice-set.entity';
import { SalesSliceSetApproval } from './entities/sales-slice-set-approval.entity';
import { SliceSetApprovalRequestPort } from './slice-set-approval-request.port';
import { setLockKey } from './slice-set.service';

// Asking to approve a draft set; who decides is the approvals service's business.
@Injectable()
export class SliceSetApprovalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly administrators: AdministratorService,
        private readonly numbering: NumberingService,
        private readonly port: SliceSetApprovalRequestPort,
    ) {}

    // One open request per set: asking again while it waits returns it.
    async request(ctx: RequestContext, setId: number): Promise<SalesSliceSetApproval> {
        const administrator = ctx.activeUserId
            ? await this.administrators.findOneByUserId(ctx, ctx.activeUserId)
            : null;
        if (!administrator) throw new UserInputError('Your account has no administrator profile');
        return withAggregateLock(this.connection, ctx, setLockKey(setId), async txCtx => {
            const set = await this.connection
                .getRepository(txCtx, SalesSliceSet)
                .findOneBy({ id: setId });
            if (!set) throw new EntityNotFoundError('SalesSliceSet', String(setId));
            if (set.status === 'approved') throw new UserInputError('The set is already approved');
            const repo = this.connection.getRepository(txCtx, SalesSliceSetApproval);
            const open = await repo.findOneBy({ setId, status: 'pending' });
            if (open) return open;
            const saved = await repo.save(
                new SalesSliceSetApproval({
                    number: await this.numbering.next(txCtx, 'slice-set-approval'),
                    setId,
                    revision: (await repo.countBy({ setId })) + 1,
                    contentVersion: set.contentVersion,
                    status: 'pending',
                    initiatorAdministratorId: String(administrator.id),
                    decidedAt: null,
                    decidedBy: null,
                    comment: null,
                    auto: false,
                }),
            );
            await this.port.enqueue(txCtx, saved.id as number);
            return saved;
        });
    }
}
