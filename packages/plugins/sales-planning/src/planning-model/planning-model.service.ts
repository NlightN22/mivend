import { Injectable } from '@nestjs/common';
import {
    EntityNotFoundError,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { In } from 'typeorm';
import { clampSkip, clampTake, getPageAndCount, withAggregateLock } from 'shared';

import { PlanningModel } from '../entities/planning-model.entity';
import { PlanningModelDimension } from '../entities/planning-model-dimension.entity';
import { resolveCode } from '../kpi-rules';
import { assertCompositionPolicy } from './composition-policy';
import { PlanningModelKindService } from './planning-model-kind.service';
import {
    assertDimensions,
    MAX_MODEL_NAME,
    PERIOD_GRANULARITY,
    type ModelDimensionInput,
} from './planning-model-rules';

export interface PlanningModelDimensionDto {
    dimension: string;
    name: string;
    position: number;
    required: boolean;
    isPeriod: boolean;
}

export interface PlanningModelDto {
    id: string;
    uuid: string;
    code: string;
    kindCode: string;
    name: string;
    granularity: string;
    active: boolean;
    system: boolean;
    compositionPolicy: string;
    reserveAllowed: boolean;
    dimensions: PlanningModelDimensionDto[];
    createdAt: Date;
}

export interface CreatePlanningModelInput {
    name: string;
    kindCode: string;
    // Omitted: the default of the kind.
    compositionPolicy?: string | null;
    dimensions: ModelDimensionInput[];
}

export const MODEL_CODE_LOCK = 'planning-model-code';
const DIMENSIONS_PER_MODEL = 20;

@Injectable()
export class PlanningModelService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly kinds: PlanningModelKindService,
    ) {}

    async list(
        ctx: RequestContext,
        options: {
            take?: number | null;
            skip?: number | null;
            kindCode?: string | null;
            active?: boolean | null;
        },
    ): Promise<{ items: PlanningModelDto[]; totalItems: number }> {
        const qb = this.connection
            .getRepository(ctx, PlanningModel)
            .createQueryBuilder('m')
            .innerJoinAndSelect('m.kind', 'kind');
        if (options.kindCode) qb.andWhere('kind.code = :kindCode', { kindCode: options.kindCode });
        if (options.active !== undefined && options.active !== null)
            qb.andWhere('m.active = :active', { active: options.active });
        qb.orderBy('m.name', 'ASC').addOrderBy('m.id', 'ASC');
        const page = await getPageAndCount(
            qb,
            clampTake(options.take ?? undefined),
            clampSkip(options.skip ?? undefined),
        );
        return { items: await this.toDtos(ctx, page.items), totalItems: page.totalItems };
    }

    async read(
        ctx: RequestContext,
        key: { id?: string | number | null; code?: string | null },
    ): Promise<PlanningModelDto> {
        const byId = key.id !== undefined && key.id !== null;
        const byCode = key.code !== undefined && key.code !== null;
        if (byId === byCode) throw new UserInputError('Pass exactly one of id or code');
        const id = Number(key.id);
        const model =
            byId && !Number.isInteger(id)
                ? null
                : await this.connection.getRepository(ctx, PlanningModel).findOne({
                      where: byCode ? { code: key.code as string } : { id },
                      relations: { kind: true },
                  });
        if (!model) throw new EntityNotFoundError('PlanningModel', String(key.code ?? key.id));
        return (await this.toDtos(ctx, [model]))[0];
    }

    async create(ctx: RequestContext, input: CreatePlanningModelInput): Promise<PlanningModelDto> {
        const name = input.name.trim();
        if (!name) throw new UserInputError('A model needs a name');
        if (name.length > MAX_MODEL_NAME) throw new UserInputError('The model name is too long');
        const { kindId, rules, defaultPolicy } = await this.kinds.rulesOf(ctx, input.kindCode);
        const compositionPolicy = input.compositionPolicy
            ? assertCompositionPolicy(input.compositionPolicy)
            : defaultPolicy;
        assertDimensions(rules, input.dimensions);
        const ids = new Map(rules.map(rule => [rule.dimension, rule.dimensionKindId]));
        return withAggregateLock(this.connection, ctx, MODEL_CODE_LOCK, async txCtx => {
            const repo = this.connection.getRepository(txCtx, PlanningModel);
            const code = await resolveCode(
                null,
                name,
                'Planning model',
                async candidate => !!(await repo.findOneBy({ code: candidate })),
            );
            const model = await repo.save(
                new PlanningModel({
                    code,
                    kindId,
                    name,
                    granularity: PERIOD_GRANULARITY,
                    compositionPolicy,
                }),
            );
            await this.connection.getRepository(txCtx, PlanningModelDimension).save(
                input.dimensions.map(
                    (dimension, position) =>
                        new PlanningModelDimension({
                            modelId: model.id as number,
                            dimensionKindId: ids.get(dimension.dimension),
                            position,
                            required: dimension.required,
                        }),
                ),
            );
            return this.read(txCtx, { id: model.id });
        });
    }

    private async toDtos(
        ctx: RequestContext,
        models: readonly PlanningModel[],
    ): Promise<PlanningModelDto[]> {
        if (models.length === 0) return [];
        const rows = await this.connection.getRepository(ctx, PlanningModelDimension).find({
            where: { modelId: In(models.map(model => model.id as number)) },
            relations: { dimensionKind: true },
            order: { position: 'ASC' },
            take: models.length * DIMENSIONS_PER_MODEL,
        });
        return models.map(model => ({
            id: String(model.id),
            uuid: model.uuid,
            code: model.code,
            kindCode: model.kind!.code,
            name: model.name,
            granularity: model.granularity,
            active: model.active,
            system: model.system,
            compositionPolicy: model.compositionPolicy,
            reserveAllowed: model.reserveAllowed,
            createdAt: model.createdAt,
            dimensions: rows
                .filter(row => row.modelId === model.id)
                .map(row => ({
                    dimension: row.dimensionKind!.code,
                    name: row.dimensionKind!.name,
                    position: row.position,
                    required: row.required,
                    isPeriod: row.dimensionKind!.isPeriod,
                })),
        }));
    }
}
