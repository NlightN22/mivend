import { gqlOk } from '../harness/graphql';
import type { ImportTarget } from './erp-import-seed';
import { BRANCH_NAMES, DEFAULT_BRANCH_ERP_ID, DEPARTMENTS } from './fixture-plan';

export interface SeededBranch {
    id: string;
    erpId: string;
}
export type SeededBranches = Record<'a' | 'b' | 'default', SeededBranch>;

type Call = <T>(query: string, variables?: Record<string, unknown>) => Promise<T>;

const callOf =
    (target: ImportTarget, token: string): Call =>
    (query, variables) =>
        gqlOk(target.baseUrl, 'admin-api', query, variables, token);

export async function readBranches(target: ImportTarget, token: string): Promise<SeededBranches> {
    const { branches } = await callOf(
        target,
        token,
    )<{ branches: { id: string; erpId: string; name: string }[] }>(
        `{ branches { id erpId name } }`,
    );
    const find = (match: (b: { erpId: string; name: string }) => boolean): SeededBranch => {
        const found = branches.find(match);
        if (!found) throw new Error('A seeded branch is missing');
        return { id: found.id, erpId: found.erpId };
    };
    return {
        a: find(b => b.name === BRANCH_NAMES.a),
        b: find(b => b.name === BRANCH_NAMES.b),
        default: find(b => b.erpId === DEFAULT_BRANCH_ERP_ID),
    };
}

// Branches and their departments are staff decisions, made through the Admin API.
export async function seedBranches(target: ImportTarget, token: string): Promise<SeededBranches> {
    const call = callOf(target, token);
    for (const name of [BRANCH_NAMES.a, BRANCH_NAMES.b])
        await call(`mutation($n: String!) { createBranch(name: $n) { id } }`, { n: name });
    const branches = await readBranches(target, token);
    await mapDepartments(target, token, branches);
    return branches;
}

// Saving a mapping re-runs the branch assignment of its departments' administrators and clients.
export async function mapDepartments(
    target: ImportTarget,
    token: string,
    branches: SeededBranches,
): Promise<void> {
    const call = callOf(target, token);
    const mapping: [string, SeededBranch][] = [
        [DEPARTMENTS.a, branches.a],
        [DEPARTMENTS.b, branches.b],
        [DEPARTMENTS.default, branches.default],
    ];
    for (const [department, branch] of mapping)
        await call(
            `mutation($d: String!, $b: String!) { setDepartmentBranch(departmentErpId: $d, branchId: $b) }`,
            { d: department, b: branch.id },
        );
}
