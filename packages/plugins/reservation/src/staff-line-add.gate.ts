import { Injectable } from '@nestjs/common';
import { RequestContext, UserInputError } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { ChecksService, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { ManagerActionSubject } from '@mivend/plugin-checks';

import { noOrganizationMessage, noPriceMessage } from './order-line-sku';
import {
    LINE_NO_ORGANIZATION_CHECK_CODE,
    LINE_NO_PRICE_CHECK_CODE,
    type StaffLineAddParams,
} from './staff-line-add.checks';

// Refuses a staff add or quote when a policy of the add-line stage blocks it; other consequences let it go on.
@Injectable()
export class StaffLineAddGate {
    constructor(
        private accessScope: AccessScopeService,
        private checks: ChecksService,
    ) {}

    async assertAllowed(ctx: RequestContext, params: StaffLineAddParams): Promise<void> {
        const actor = await this.accessScope.getActorIdentity(ctx);
        const subject: ManagerActionSubject<StaffLineAddParams> = { ...actor, params };
        const { findings } = await this.checks.evaluate(
            ctx,
            MANAGER_SUBJECT_TYPE,
            subject,
            MANAGER_STAGES.addLine,
        );
        const blocking = findings.filter(f => f.consequence === 'block');
        if (blocking.some(f => f.checkCode === LINE_NO_PRICE_CHECK_CODE)) {
            throw new UserInputError(noPriceMessage(params.sku));
        }
        if (blocking.some(f => f.checkCode === LINE_NO_ORGANIZATION_CHECK_CODE)) {
            throw new UserInputError(noOrganizationMessage(params.sku));
        }
    }
}
