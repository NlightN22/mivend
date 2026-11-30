import { Inject } from '@nestjs/common';
import { Parent, ResolveField, Resolver } from '@nestjs/graphql';

import { approvalCardUrl } from '../list/approval-card-url';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';

// The field is declared in the territories schema; the card base URL lives here.
@Resolver('TerritoryTransferRequest')
export class TransferApprovalUrlResolver {
    constructor(
        @Inject(EXTERNAL_APPROVALS_OPTIONS) private readonly options: ExternalApprovalsOptions,
    ) {}

    @ResolveField()
    approvalUrl(@Parent() request: { approvalId: string | null }): string | null {
        return approvalCardUrl(this.options.baseUrl, request.approvalId);
    }
}
