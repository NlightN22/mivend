import { Inject } from '@nestjs/common';
import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { gql } from 'graphql-tag';

import { approvalCardUrl } from '../list/approval-card-url';
import { EXTERNAL_APPROVALS_OPTIONS } from '../types';
import type { ExternalApprovalsOptions } from '../types';

export const transferApprovalUrlSchema = gql`
    extend type TerritoryTransferRequest {
        "The card of the approval in the approvals service, once it has an approval id."
        approvalUrl: String
    }
`;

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
