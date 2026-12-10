import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import { ContractCommandBuilder } from './contract-command.builder';
import { CounterpartyCommandBuilder } from './counterparty-command.builder';
import type { OutboundBuildResult } from './outbound-gateway';
import { TradingPointCommandBuilder } from './trading-point-command.builder';
import type { VersionedEventType } from './versioned-entities';

export interface VersionedEntityBuilder {
    build(ctx: RequestContext, key: string): Promise<OutboundBuildResult>;
}

// Which builder reads the current record for each registered versioned type.
@Injectable()
export class VersionedEntityBuilders {
    private readonly byType: Record<VersionedEventType, VersionedEntityBuilder>;

    constructor(
        tradingPoint: TradingPointCommandBuilder,
        counterparty: CounterpartyCommandBuilder,
        contract: ContractCommandBuilder,
    ) {
        this.byType = {
            'trading-point.changed': tradingPoint,
            'counterparty.changed': counterparty,
            'contract.changed': contract,
        };
    }

    get(eventType: VersionedEventType): VersionedEntityBuilder {
        return this.byType[eventType];
    }
}
