import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection, UserInputError } from '@vendure/core';

import { PlanningModelKind } from '../entities/planning-model-kind.entity';
import { PlanningModelKindDimension } from '../entities/planning-model-kind-dimension.entity';
import type { KindDimensionRule } from './planning-model-rules';

export interface KindDimensionDto extends KindDimensionRule {
    name: string;
}

export interface PlanningModelKindDto {
    code: string;
    name: string;
    defaultCompositionPolicy: string;
    dimensions: KindDimensionDto[];
}

export interface KindRules {
    kindId: number;
    defaultPolicy: string;
    rules: Array<KindDimensionRule & { dimensionKindId: number }>;
}

const KIND_CEILING = 50;
const KIND_DIMENSION_CEILING = 500;

// The reference rows: which kinds of model exist and which dimensions each may carry.
@Injectable()
export class PlanningModelKindService {
    constructor(private readonly connection: TransactionalConnection) {}

    async list(ctx: RequestContext): Promise<PlanningModelKindDto[]> {
        const kinds = await this.connection
            .getRepository(ctx, PlanningModelKind)
            .find({ order: { sortOrder: 'ASC' }, take: KIND_CEILING });
        const links = await this.links(ctx);
        return kinds.map(kind => ({
            code: kind.code,
            name: kind.name,
            defaultCompositionPolicy: kind.defaultCompositionPolicy,
            dimensions: links
                .filter(link => link.kindId === kind.id)
                .map(link => ({
                    dimension: link.dimensionKind!.code,
                    name: link.dimensionKind!.name,
                    required: link.required,
                    isPeriod: link.dimensionKind!.isPeriod,
                })),
        }));
    }

    async rulesOf(ctx: RequestContext, kindCode: string): Promise<KindRules> {
        const kind = await this.connection
            .getRepository(ctx, PlanningModelKind)
            .findOneBy({ code: kindCode });
        if (!kind) throw new UserInputError(`Unknown planning model kind ${kindCode}`);
        const links = (await this.links(ctx)).filter(link => link.kindId === kind.id);
        return {
            kindId: kind.id as number,
            defaultPolicy: kind.defaultCompositionPolicy,
            rules: links.map(link => ({
                dimension: link.dimensionKind!.code,
                dimensionKindId: link.dimensionKindId,
                required: link.required,
                isPeriod: link.dimensionKind!.isPeriod,
            })),
        };
    }

    private links(ctx: RequestContext): Promise<PlanningModelKindDimension[]> {
        return this.connection.getRepository(ctx, PlanningModelKindDimension).find({
            relations: { dimensionKind: true },
            order: { dimensionKind: { sortOrder: 'ASC' } },
            take: KIND_DIMENSION_CEILING,
        });
    }
}
