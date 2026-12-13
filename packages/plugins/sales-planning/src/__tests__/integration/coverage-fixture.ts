import type { RequestContext } from '@vendure/core';
import { ReportingHierarchyService } from '@mivend/plugin-access-control';
import { Territory, TerritoryScopeService } from '@mivend/plugin-territories';

import { PlanCoverageProductsService } from '../../coverage/plan-coverage-products.service';
import { PlanCoverageService } from '../../coverage/plan-coverage.service';
import { SalesPlanCancellation } from '../../entities/sales-plan-cancellation.entity';
import { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { SalesPlanPartnerAccessService } from '../../sales-plan-partner-access.service';
import { SalesPlanCancellationDecisionService } from '../../sales-plan-cancellation-decision.service';
import { SalesPlanLifecycleService } from '../../sales-plan-lifecycle.service';
import { createCompositionFixture, type CompositionFixture } from './composition-fixture';

export const TODAY = new Date().toISOString().slice(0, 10);
const [year, month] = TODAY.split('-').map(Number);
const THIS_MONTH = {
    from: `${TODAY.slice(0, 7)}-01`,
    to: new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10),
};

export interface Caller {
    kind: 'all' | 'department' | 'own';
    administratorId: string;
}

export interface CoverageFixture {
    f: CompositionFixture;
    coverage: PlanCoverageService;
    products: PlanCoverageProductsService;
    as: (caller: Caller) => void;
    // Who may read partners by name: the whole company, or the partners owned by these administrators.
    partnerScope: (all: boolean, administratorIds?: string[]) => void;
    productTerritory: () => Promise<number>;
    approvePlan: (territoryId: number) => Promise<{ planId: number; versionId: number }>;
    cancelPlan: (plan: { planId: number; versionId: number }) => Promise<void>;
}

// The composition fixture with plans of the running month and the real reporting hierarchy over a test table.
export async function createCoverageFixture(tag: string): Promise<CoverageFixture> {
    const f = await createCompositionFixture(tag);
    await f.dataSource.query(
        `CREATE TABLE "employee_manager" ("erpId" varchar NOT NULL, "managerErpIds" text[] NOT NULL,
            "isActive" boolean NOT NULL DEFAULT true, "isDeleted" boolean NOT NULL DEFAULT false);
         CREATE TABLE "manufacturer" ("id" integer PRIMARY KEY, "name" varchar NOT NULL)`,
    );
    let caller: Caller = { kind: 'all', administratorId: '1' };
    const scopes = new TerritoryScopeService(
        f.connection,
        { resolveTerritoryScope: async () => caller } as never,
        {} as never,
        new ReportingHierarchyService(f.connection),
    );
    let partnerScope = { all: true, administratorIds: [] as string[] };
    const coverage = new PlanCoverageService(
        f.connection,
        scopes,
        new SalesPlanPartnerAccessService(f.connection, {
            resolve: async () => partnerScope,
        } as never),
    );
    const lifecycle = new SalesPlanLifecycleService(f.connection);
    return {
        f,
        coverage,
        products: new PlanCoverageProductsService(f.connection, coverage),
        as: next => {
            caller = next;
        },
        partnerScope: (all, administratorIds = []) => {
            partnerScope = { all, administratorIds };
        },
        productTerritory: async () =>
            Number(
                (await f.dataSource.getRepository(Territory).findOneByOrFail({ type: 'product' }))
                    .id,
            ),
        approvePlan: async territoryId => {
            const { plan, version } = await f.plans.createPlan(f.ctx, {
                periodStart: THIS_MONTH.from,
                periodEnd: THIS_MONTH.to,
                departmentErpId: 'dept-1',
                territoryId,
                ownerAdministratorId: '9',
                basis: 'orders',
                kpiCodes: ['turnover'],
                createdByAdministratorId: '1',
            });
            const versionId = version.id as number;
            await lifecycle.submit(f.ctx, versionId, {} as never);
            const sent = await f.dataSource
                .getRepository(SalesPlanVersion)
                .findOneByOrFail({ id: versionId });
            await lifecycle.applyDecision(f.ctx, {
                versionId,
                entityVersion: sent.versionNumber,
                outcome: 'approved',
                decidedBy: 'approver',
            });
            return { planId: plan.id as number, versionId };
        },
        cancelPlan: async plan => {
            const ctx: RequestContext = f.ctx;
            const row = await f.dataSource.getRepository(SalesPlanCancellation).save(
                new SalesPlanCancellation({
                    number: String(plan.planId).padStart(9, '9'),
                    ...plan,
                    revision: 1,
                    reason: 'wrong period',
                    status: 'pending',
                    initiatorAdministratorId: '1',
                }),
            );
            await new SalesPlanCancellationDecisionService(f.connection).applyDecision(ctx, {
                cancellationId: row.id as number,
                revision: 1,
                outcome: 'approved',
                comment: null,
                decidedBy: 'approver',
                auto: false,
            });
        },
    };
}
