import { describe, expect, it } from 'vitest';

import type { SalesPlan } from '../../entities/sales-plan.entity';
import type { SalesPlanVersion } from '../../entities/sales-plan-version.entity';
import { toPlanDto } from '../../sales-plan-mapping';

const plan = {
    id: 1,
    uuid: 'u',
    number: '0010000001',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    departmentErpId: 'dept-1',
    ownerAdministratorId: '7',
    parentPlanId: null,
    modelId: null,
    effectiveVersionId: null,
    createdAt: new Date(),
} as unknown as SalesPlan;
const version = {
    id: 2,
    planId: 1,
    versionNumber: 1,
    status: 'draft',
    basis: 'orders',
    justification: 'Why',
    submittedAt: null,
    decidedAt: null,
    createdAt: new Date(),
} as unknown as SalesPlanVersion;
const departments = new Map([['dept-1', 'Sales']]);
const owners = new Map([['7', 'Boss Owner']]);

describe('toPlanDto', () => {
    it('names the planning model and its grain, null for a plan without one', () => {
        const may = { whole: true, lines: true, wholeRead: true, cancellationPending: false };
        const withModel = toPlanDto(
            { ...plan, modelId: 4 } as unknown as SalesPlan,
            version,
            departments,
            owners,
            may,
            {
                name: 'Territory plan',
                kindCode: 'territory',
                granularity: 'month',
                compositionPolicy: 'DYNAMIC',
            },
        );
        expect(withModel).toMatchObject({
            modelId: '4',
            modelName: 'Territory plan',
            modelKindCode: 'territory',
            modelGranularity: 'month',
            compositionPolicy: 'DYNAMIC',
        });
        expect(toPlanDto(plan, version, departments, owners, may)).toMatchObject({
            modelId: null,
            modelName: null,
        });
    });

    it('shows the owner and the justification to a reader of the whole plan', () => {
        const dto = toPlanDto(plan, version, departments, owners, {
            whole: true,
            lines: true,
            wholeRead: true,
            cancellationPending: false,
        });
        expect(dto).toMatchObject({
            ownerAdministratorId: '7',
            ownerName: 'Boss Owner',
            departmentName: 'Sales',
        });
        expect(dto.latestVersion.justification).toBe('Why');
    });

    it('hides the owner and the justification from a person who sees a part, keeps the department name', () => {
        const dto = toPlanDto(plan, version, departments, owners, {
            whole: false,
            lines: true,
            wholeRead: false,
            cancellationPending: false,
        });
        expect(dto).toMatchObject({
            ownerAdministratorId: null,
            ownerName: null,
            departmentName: 'Sales',
        });
        expect(dto.latestVersion.justification).toBeNull();
    });

    it('offers no revision while a cancellation waits', () => {
        const approved = { ...version, status: 'approved' } as SalesPlanVersion;
        const may = { whole: true, lines: true, wholeRead: true };
        const dto = (cancellationPending: boolean): ReturnType<typeof toPlanDto> =>
            toPlanDto(plan, approved, departments, owners, { ...may, cancellationPending });
        expect(dto(false).canRevise).toBe(true);
        expect(dto(true).canRevise).toBe(false);
    });
});
