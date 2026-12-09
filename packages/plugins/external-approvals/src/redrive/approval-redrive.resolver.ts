import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { gql } from 'graphql-tag';

import { ApprovalRedriveService } from './approval-redrive.service';
import type { RedriveResult } from './approval-redrive.service';

const MAX_REDRIVE_IDS = 100;

export const approvalRedriveSchema = gql`
    type ApprovalRedriveResult {
        id: ID!
        "APPLIED, STALE, REJECTED (still rejected, payload kept), DUPLICATE, FOREIGN, NOT_FOUND, NOT_REJECTED or NO_PAYLOAD."
        outcome: String!
    }

    extend type Mutation {
        "Re-processes the stored payload of rejected approval results (1 to 100 result row ids, the number after 'approvals:' in the inbound errors list); a result that is now valid is applied once. Needs RecoverIntegrationEvents."
        redriveRejectedApprovalResults(ids: [ID!]!): [ApprovalRedriveResult!]!
    }
`;

@Resolver()
export class ApprovalRedriveResolver {
    constructor(private readonly redrive: ApprovalRedriveService) {}

    @Mutation()
    @Allow(CustomPermission.RecoverIntegrationEvents.Permission)
    redriveRejectedApprovalResults(
        @Ctx() ctx: RequestContext,
        @Args() args: { ids: string[] },
    ): Promise<RedriveResult[]> {
        if (args.ids.length === 0 || args.ids.length > MAX_REDRIVE_IDS) {
            throw new UserInputError(`Pass between 1 and ${MAX_REDRIVE_IDS} result row ids`);
        }
        const ids = args.ids.map(raw => {
            const id = Number(raw);
            if (!Number.isSafeInteger(id) || id <= 0) {
                throw new UserInputError(`Invalid row id: ${raw}`);
            }
            return id;
        });
        return this.redrive.redrive(ctx, ids);
    }
}
