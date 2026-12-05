import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';

import { Territory } from './entities/territory.entity';
import { TerritoryScopeService } from './territory-scope.service';
import type { TerritoryType } from './types';

export interface TransferPair {
    from: Territory;
    to: Territory;
}

// The source must be writable for the caller, the target any territory of the channel; both active, one channel, one type.
@Injectable()
export class TransferPairService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: TerritoryScopeService,
    ) {}

    async load(
        ctx: RequestContext,
        fromId: number,
        toId: number,
        type: TerritoryType,
    ): Promise<TransferPair> {
        if (fromId === toId) throw new UserInputError('Choose another territory');
        const from = await this.scopes.loadWritable(ctx, fromId);
        // Any territory of the channel is a target, whatever its department.
        const to = await this.connection.getRepository(ctx, Territory).findOneBy({ id: toId });
        if (!to) throw new EntityNotFoundError('Territory', toId);
        if (from.status !== 'active' || to.status !== 'active') {
            throw new UserInputError('Both territories must be active');
        }
        if (from.type !== type || to.type !== type) {
            throw new UserInputError(`Only ${type} territories support this transfer`);
        }
        if (from.channelId !== to.channelId) {
            throw new UserInputError('The territories belong to different sales channels');
        }
        return { from, to };
    }
}
