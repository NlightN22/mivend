import { Injectable } from '@nestjs/common';
import { Permission, RequestContext, TransactionalConnection } from '@vendure/core';
import { AccessScopeService, CustomPermission } from '@mivend/plugin-access-control';

import { PartnerCreditChangeRequest } from '../entities/partner-credit-change-request.entity';
import { PartnerOwnerLookupService } from '../owner/partner-owner-lookup.service';
import { canSeePartner } from '../partner-rules';
import { PartnerScopeService } from '../partner-scope.service';
import { minorToNumber } from './contract-limit-caps';
import type { MainContractStep, UpperLevelNeed } from './contract-limit-upper-levels';

export type PartnerStepBlock = 'NO_RIGHT' | 'OUT_OF_SCOPE' | 'NO_ERP_ID';

export interface PartnerStep {
    blockedBy: PartnerStepBlock | null;
    partnerId: string | null;
    requiredAmount: string | null;
    requiredTermDays: number | null;
    openRequestNumber: string | null;
}

export interface UpperLevels {
    mainContract: MainContractStep | null;
    daysBlock: UpperLevelNeed['daysBlock'];
    partner: PartnerStep | null;
}

// Tells who can raise the partner figures; a caller who may not see the partner learns no figure of it.
@Injectable()
export class ContractLimitUpperLevelsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly accessScope: AccessScopeService,
        private readonly scopes: PartnerScopeService,
        private readonly owners: PartnerOwnerLookupService,
    ) {}

    async describe(
        ctx: RequestContext,
        need: UpperLevelNeed,
        partnerId: number | null,
    ): Promise<UpperLevels> {
        return {
            mainContract: need.main,
            daysBlock: need.daysBlock,
            partner:
                need.partner && partnerId !== null
                    ? await this.partnerStep(ctx, partnerId, need.partner)
                    : null,
        };
    }

    private async partnerStep(
        ctx: RequestContext,
        partnerId: number,
        need: NonNullable<UpperLevelNeed['partner']>,
    ): Promise<PartnerStep> {
        const owner = (await this.owners.ownersOf(ctx, [partnerId])).get(partnerId) ?? null;
        const has = (p: Permission): boolean => ctx.userHasPermissions([p]);
        const canRead =
            has(CustomPermission.ReadPartners.Permission) &&
            canSeePartner(await this.scopes.resolve(ctx), owner);
        const open = canRead
            ? await this.connection
                  .getRepository(ctx, PartnerCreditChangeRequest)
                  .findOne({ where: { partnerId, status: 'submitted' } })
            : null;
        return {
            blockedBy: await this.blockOf(ctx, owner),
            partnerId: canRead ? String(partnerId) : null,
            requiredAmount:
                canRead && need.amountMinor !== null
                    ? minorToNumber(need.amountMinor).toFixed(2)
                    : null,
            requiredTermDays: canRead ? need.termDays : null,
            openRequestNumber: open?.number ?? null,
        };
    }

    private async blockOf(
        ctx: RequestContext,
        owner: string | null,
    ): Promise<PartnerStepBlock | null> {
        if (
            !ctx.userHasPermissions([CustomPermission.EditPartners.Permission]) ||
            !ctx.userHasPermissions([CustomPermission.ReadPartners.Permission])
        ) {
            return 'NO_RIGHT';
        }
        if (!canSeePartner(await this.scopes.resolve(ctx, true), owner)) return 'OUT_OF_SCOPE';
        return (await this.accessScope.getActorErpId(ctx)) ? null : 'NO_ERP_ID';
    }
}
