import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import type { ID } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { RebateAgreementError } from './rebate-agreement.service';
import { assertSeesPartners } from './rebate-identity';
import { guarded } from './rebate-program-guarded';
import { RebateProgramReadService } from './rebate-program-read.service';
import { RebatePublicationService } from './rebate-publication.service';
import { RebateReadService } from './rebate-read.service';
import { RebateRecipientChangeService } from './rebate-recipient-change.service';
import { RebateVisibilityService } from './rebate-visibility.service';
import { RebateRecipientService } from './rebate-recipient.service';

const MANAGE_AGREEMENT = CustomPermission.ManageRebateAgreement.Permission;
const MANAGE_PROGRAM = CustomPermission.ManageRebateProgram.Permission;

type Row = Record<string, unknown> | null;

interface Participant {
    programUuid: string;
    partnerUuid: string;
}

function counterpartyKey(id: ID): number {
    const value = Number(id);
    if (!Number.isInteger(value)) throw new UserInputError('rebate.RECIPIENT_NOT_OF_PARTNER');
    return value;
}

@Resolver()
export class RebatePartiesResolver {
    constructor(
        private readonly recipients: RebateRecipientService,
        private readonly changes: RebateRecipientChangeService,
        private readonly publications: RebatePublicationService,
        private readonly agreements: RebateReadService,
        private readonly programs: RebateProgramReadService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Transaction()
    @Mutation()
    @Allow(MANAGE_AGREEMENT)
    async setRebateAgreementRecipient(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; counterpartyId: ID },
    ): Promise<Row> {
        assertSeesPartners(ctx);
        await this.visibility.assertAgreement(ctx, args.uuid);
        try {
            await this.recipients.setForAgreement(
                ctx,
                args.uuid,
                counterpartyKey(args.counterpartyId),
            );
        } catch (error) {
            if (error instanceof RebateAgreementError) {
                throw new UserInputError(`rebate.${error.code}`);
            }
            throw error;
        }
        return this.agreements.agreement(ctx, args.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE_AGREEMENT)
    async requestRebateRecipientChange(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; counterpartyId: ID },
    ): Promise<Row> {
        try {
            await this.changes.request(ctx, args.uuid, counterpartyKey(args.counterpartyId));
        } catch (error) {
            if (error instanceof RebateAgreementError) {
                throw new UserInputError(`rebate.${error.code}`);
            }
            throw error;
        }
        return this.agreements.agreement(ctx, args.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE_PROGRAM)
    setRebateParticipationRecipient(
        @Ctx() ctx: RequestContext,
        @Args() args: Participant & { counterpartyId: ID },
    ): Promise<Row> {
        assertSeesPartners(ctx);
        return guarded(async () => {
            await this.recipients.setForParticipation(
                ctx,
                args.programUuid,
                args.partnerUuid,
                counterpartyKey(args.counterpartyId),
            );
            return this.programs.participation(ctx, args.programUuid, args.partnerUuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE_PROGRAM)
    publishRebateProgram(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; published: boolean },
    ): Promise<Row> {
        return guarded(async () => {
            await this.publications.setProgram(ctx, args.uuid, args.published);
            return this.programs.program(ctx, args.uuid);
        });
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE_PROGRAM)
    publishRebateParticipation(
        @Ctx() ctx: RequestContext,
        @Args() args: Participant & { published: boolean },
    ): Promise<Row> {
        assertSeesPartners(ctx);
        return guarded(async () => {
            await this.publications.setParticipation(
                ctx,
                args.programUuid,
                args.partnerUuid,
                args.published,
            );
            return this.programs.participation(ctx, args.programUuid, args.partnerUuid);
        });
    }
}
