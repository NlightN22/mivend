import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { SalesPlanVersion } from './entities/sales-plan-version.entity';
import { SalesPlanReadService } from './sales-plan-read.service';
import { SalesPlanScopeService } from './sales-plan-scope.service';
import type { KpiCountParams, SliceDimension } from './types';

export interface VersionKpiDto {
    code: string;
    name: string;
    unit: string;
    additive: boolean;
    factSource: string | null;
    definitionVersion: number;
    count: KpiCountParams | null;
    filters: Array<{
        dimension: SliceDimension;
        setCode: string;
        setName: string;
        memberCount: number;
        ruleCount: number;
    }>;
}

// The KPIs of a plan version as it froze them, for anyone who may read the plan; the members themselves stay with the KPI owner.
@Injectable()
export class SalesPlanVersionKpisService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly scopes: SalesPlanScopeService,
        private readonly read: SalesPlanReadService,
    ) {}

    async list(ctx: RequestContext, versionId: number): Promise<VersionKpiDto[]> {
        const scope = await this.scopes.resolve(ctx);
        const version = await this.connection
            .getRepository(ctx, SalesPlanVersion)
            .findOneBy({ id: versionId });
        if (!version || !(await this.read.isVisible(ctx, scope, version.planId))) return [];
        return Object.entries(version.snapshot?.kpis ?? {}).map(([code, kpi]) => ({
            code,
            name: kpi.name,
            unit: kpi.unit,
            additive: kpi.additive,
            factSource: kpi.factSource,
            definitionVersion: kpi.definitionVersion,
            count: kpi.count ?? null,
            filters: kpi.filters.flatMap(({ setCode }) => {
                const set = version.snapshot?.sets?.[setCode];
                return set
                    ? [
                          {
                              dimension: set.dimension,
                              setCode,
                              setName: set.name,
                              memberCount: new Set(set.runs.flatMap(run => run.members)).size,
                              ruleCount: set.rules?.length ?? 0,
                          },
                      ]
                    : [];
            }),
        }));
    }
}
