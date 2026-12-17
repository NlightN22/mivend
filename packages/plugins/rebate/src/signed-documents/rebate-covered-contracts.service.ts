import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateAgreementError } from '../rebate-agreement.service';
import { RebateApprovalService } from '../rebate-approval.service';
import {
    MAX_COVERED_CONTRACTS,
    contractsOfPartner,
    insertCovered,
} from './rebate-covered-contracts';

// The contracts an agreement is signed against; terms of the agreement, so they change only in a draft.
@Injectable()
export class RebateCoveredContractsService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly approvals: RebateApprovalService,
    ) {}

    // Replaces the list. A contract that is not a customer contract of the partner's linked counterparties refuses the whole call.
    async set(ctx: RequestContext, agreementUuid: string, contractIds: number[]): Promise<void> {
        const ids = [...new Set(contractIds)];
        if (ids.length === 0) throw new RebateAgreementError('COVERED_CONTRACTS_REQUIRED');
        if (ids.length > MAX_COVERED_CONTRACTS)
            throw new RebateAgreementError('INVALID', ['contractIds']);
        await this.approvals.holdRules(ctx, agreementUuid, async (txCtx, editable) => {
            const [row] = await ctxQuery<Array<{ partnerUuid: string }>>(
                this.connection,
                txCtx,
                `SELECT "partnerUuid" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
                [agreementUuid],
            );
            if (!row) throw new RebateAgreementError('NOT_FOUND');
            if (!editable) throw new RebateAgreementError('NOT_EDITABLE');
            const own = await contractsOfPartner(this.connection, txCtx, row.partnerUuid, ids);
            const ownIds = new Set(own.map(c => c.contractId));
            const foreign = ids.filter(id => !ownIds.has(id));
            if (foreign.length > 0) {
                throw new RebateAgreementError('CONTRACT_NOT_OF_PARTNER', foreign.map(String));
            }
            await ctxQuery(
                this.connection,
                txCtx,
                `DELETE FROM rebate_agreement_contract WHERE "agreementUuid" = $1`,
                [agreementUuid],
            );
            await insertCovered(this.connection, txCtx, agreementUuid, ids);
        });
    }
}
