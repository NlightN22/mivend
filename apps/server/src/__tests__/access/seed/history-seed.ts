import { gqlOk } from '../harness/graphql';
import { COUNTERPARTIES, placedBranch } from './fixture-plan';
import type { PointedSeedIds } from './seed-ids';

export const HISTORY_COMMENT = 'access history seed';

// Every counterparty and point gets a version row through a real staff mutation (#263 history).
export async function seedHistory(
    baseUrl: string,
    superadmin: string,
    ids: PointedSeedIds,
): Promise<void> {
    const call = (query: string, variables: Record<string, unknown>): Promise<unknown> =>
        gqlOk(baseUrl, 'admin-api', query, variables, superadmin);
    for (const c of COUNTERPARTIES) {
        // The override stays as it is; the call still records a Counterparty version.
        const placed = placedBranch(c);
        await call(
            `mutation($c: ID!, $b: String) { setCounterpartyBranchOverride(counterpartyId: $c, branchId: $b) }`,
            { c: ids.counterparties[c.key], b: placed ? ids.branches[placed] : null },
        );
        await call(
            `mutation($id: ID!, $t: String) { updateTradingPointDetails(id: $id, input: { deliveryComment: $t }) { id } }`,
            { id: ids.points[c.key], t: HISTORY_COMMENT },
        );
    }
}
