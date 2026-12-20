import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { GraphQLError } from 'graphql';
import { ctxQuery } from 'shared';

import type { DistributionSize } from './distribution-plan-body';

export const DISTRIBUTION_PLAN_NO_ORGANIZATION = 'DISTRIBUTION_PLAN_NO_ORGANIZATION';
export const DISTRIBUTION_PLAN_SINGLE_KPI = 'DISTRIBUTION_PLAN_SINGLE_KPI';
export const DISTRIBUTION_PLAN_TOTAL_TOO_LARGE = 'DISTRIBUTION_PLAN_TOTAL_TOO_LARGE';

const MAX_TOTAL = 999_999_999;

// A distribution plan names no company: it goes up under all active organizations, as a company plan cancellation does.
const DISTRIBUTION_SQL = `SELECT count(DISTINCT l.metric)::int AS "kpiCount",
        COALESCE(sum(l.amount), 0)::text AS positions,
        count(DISTINCT split_part(l."subjectId", ':', 1))::int AS "territoryCount",
        count(DISTINCT substr(l."subjectId", strpos(l."subjectId", ':') + 1))::int AS "brandCount",
        (SELECT min("erpId") FROM organization_requisites WHERE "isActive") AS "organizationErpId",
        (SELECT CASE WHEN count(*) = 1 THEN left(min("legalName"), 200)
                ELSE 'Организации компании (' || count(*) || ')' END
           FROM organization_requisites WHERE "isActive") AS "organizationName"
    FROM sales_plan_line l WHERE l."versionId" = $1 AND l.kind = 'distribution'`;

interface DistributionRow {
    kpiCount: number;
    positions: string;
    territoryCount: number;
    brandCount: number;
    organizationErpId: string | null;
    organizationName: string | null;
}

export interface DistributionFacts {
    departmentErpId: string;
    departmentName: string | null;
    subjectName: string | null;
    distribution: DistributionSize;
}

const refusal = (code: string, message: string): GraphQLError =>
    new GraphQLError(message, { extensions: { code } });

export async function loadDistributionFacts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    versionId: number,
): Promise<DistributionFacts> {
    const [row] = await ctxQuery<DistributionRow[]>(connection, ctx, DISTRIBUTION_SQL, [versionId]);
    if (row.organizationErpId === null) {
        throw refusal(
            DISTRIBUTION_PLAN_NO_ORGANIZATION,
            'A distribution plan is filed under the company: no active organization is known',
        );
    }
    if (row.kpiCount !== 1) {
        throw refusal(
            DISTRIBUTION_PLAN_SINGLE_KPI,
            'A distribution plan is sent for approval with exactly one partner count KPI',
        );
    }
    const positions = Number(row.positions);
    if (positions > MAX_TOTAL) {
        throw refusal(
            DISTRIBUTION_PLAN_TOTAL_TOO_LARGE,
            `The total of distribution positions is above ${MAX_TOTAL}`,
        );
    }
    return {
        departmentErpId: row.organizationErpId,
        departmentName: row.organizationName,
        subjectName: row.organizationName,
        distribution: {
            positions,
            territoryCount: row.territoryCount,
            brandCount: row.brandCount,
        },
    };
}
