import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { Contract, Counterparty } from '@mivend/plugin-counterparty';

import { toContractCommandPayload } from './contract-command.payload';
import { CurrencyResolver } from './currency-resolver.service';
import { outboundNoop, outboundSend, outboundSkip, OutboundGateway } from './outbound-gateway';
import type { OutboundBuildResult } from './outbound-gateway';

// Builds the whole current portal-owned record of one contract (never a delta), so quick edits collapse into the
// latest state. Runs under the contract's outbound lock, which makes the version guards race-free.
@Injectable()
export class ContractCommandBuilder {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly gateway: OutboundGateway,
        private readonly currencies: CurrencyResolver,
    ) {}

    async build(ctx: RequestContext, uuid: string): Promise<OutboundBuildResult> {
        const contract = await this.connection
            .getRepository(ctx, Contract)
            .findOne({ where: { uuid } });
        if (!contract) return outboundSkip(`contract ${uuid} not found`);
        const counterparty = await this.connection
            .getRepository(ctx, Counterparty)
            .findOne({ where: { id: contract.counterpartyId } });
        if (!counterparty) return outboundSkip(`contract ${uuid} has no counterparty`);
        const currencyId = contract.currency
            ? await this.currencies.idOf(ctx, contract.currency)
            : null;
        if (contract.currency && !currencyId) {
            return outboundSkip(`contract ${uuid}: currency ${contract.currency} not synced yet`);
        }

        const { version } = contract;
        if (await this.gateway.hasEntryAtOrAbove(ctx, 'contract.changed', uuid, version)) {
            return outboundNoop(`contract ${uuid} version ${version} already queued`);
        }
        await this.gateway.skipOlderWaiting(ctx, 'contract.changed', uuid, version);

        const eventId = randomUUID();
        return outboundSend([
            {
                eventId,
                payload: toContractCommandPayload(
                    contract,
                    { counterpartyErpId: counterparty.erpId, currencyId },
                    eventId,
                    new Date(),
                ),
            },
        ]);
    }
}
