import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { withAggregateLock } from 'shared';

import { PlanningModel } from '../entities/planning-model.entity';
import { assertCompositionPolicy } from './composition-policy';
import { MAX_MODEL_NAME } from './planning-model-rules';
import { PlanningModelService, type PlanningModelDto } from './planning-model.service';

export const modelLockKey = (id: number): string => `planning-model:${id}`;

// Name, active flag and composition policy: the key dimensions never change once plans may rest on them; a plan keeps the policy it froze.
@Injectable()
export class PlanningModelEditService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly models: PlanningModelService,
    ) {}

    async rename(
        ctx: RequestContext,
        id: string | number,
        name: string,
    ): Promise<PlanningModelDto> {
        const trimmed = name.trim();
        if (!trimmed) throw new UserInputError('A model needs a name');
        if (trimmed.length > MAX_MODEL_NAME) throw new UserInputError('The model name is too long');
        return this.change(ctx, id, row => {
            row.name = trimmed;
        });
    }

    async setCompositionPolicy(
        ctx: RequestContext,
        id: string | number,
        policy: string,
    ): Promise<PlanningModelDto> {
        const compositionPolicy = assertCompositionPolicy(policy);
        return this.change(ctx, id, row => {
            row.compositionPolicy = compositionPolicy;
        });
    }

    setActive(
        ctx: RequestContext,
        id: string | number,
        active: boolean,
    ): Promise<PlanningModelDto> {
        return this.change(ctx, id, row => {
            row.active = active;
        });
    }

    setReserveAllowed(
        ctx: RequestContext,
        id: string | number,
        reserveAllowed: boolean,
    ): Promise<PlanningModelDto> {
        return this.change(ctx, id, row => {
            row.reserveAllowed = reserveAllowed;
        });
    }

    private async change(
        ctx: RequestContext,
        id: string | number,
        apply: (row: PlanningModel) => void,
    ): Promise<PlanningModelDto> {
        const modelId = Number(id);
        if (!Number.isInteger(modelId)) throw new EntityNotFoundError('PlanningModel', String(id));
        return withAggregateLock(this.connection, ctx, modelLockKey(modelId), async txCtx => {
            const repo = this.connection.getRepository(txCtx, PlanningModel);
            const row = await repo.findOne({
                where: { id: modelId },
                lock: { mode: 'pessimistic_write' },
                loadEagerRelations: false,
            });
            if (!row) throw new EntityNotFoundError('PlanningModel', String(id));
            if (row.system) throw new UserInputError('A system planning model cannot be changed');
            apply(row);
            await repo.save(row);
            return this.models.read(txCtx, { id: modelId });
        });
    }
}
