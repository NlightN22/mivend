import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, type Finding } from '@mivend/plugin-checks';
import { RequestContext } from '@vendure/core';

import { PartnerBlockService } from './partner-block.service';
import { PARTNER_BLOCKED_CHECK_CODE } from './partner-blocked-order';

interface BlockedSubject {
    buyerCounterpartyId: string | null;
}

// Rule text: docs/partner-risk.md. The consequence is the policy row of stage `cart` (default block); the order guards read it.
@Injectable()
export class PartnerBlockedCheckRegistrar implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private blocks: PartnerBlockService,
    ) {}

    onModuleInit(): void {
        this.registry.registerCheck<BlockedSubject>({
            code: PARTNER_BLOCKED_CHECK_CODE,
            subjectType: 'order',
            stages: ['cart'],
            description: 'No new order while the partner of the buyer has an active block.',
            stageDefaults: { cart: 'block' },
            evaluate: (subject, { ctx }) => this.evaluate(ctx, subject),
        });
    }

    private async evaluate(ctx: RequestContext, subject: BlockedSubject): Promise<Finding[]> {
        const id = Number(subject.buyerCounterpartyId);
        if (!Number.isInteger(id) || id <= 0) return [];
        const active = await this.blocks.activeBlocksOfCounterparty(ctx, id);
        return active.map(block => ({
            severity: 'error',
            messageKey: 'partner.blocked',
            facts: { blockNumber: block.number, level: block.level },
        }));
    }
}
