import { gql } from './api';
import type { RawLine } from './tree';

export async function setManagerAmounts(
    versionId: string,
    amounts: { lineId: string; amount: number }[],
): Promise<void> {
    await gql(
        'director',
        `mutation($v: ID!, $c: [SalesPlanLineChangeInput!]!) {
            updateSalesPlanLines(versionId: $v, changes: $c) { id }
        }`,
        {
            v: versionId,
            c: amounts.map(a => ({ lineId: a.lineId, targetAmount: a.amount, amount: a.amount })),
        },
    );
}

// The manager line is split over its partner lines by relative weights (integer arithmetic, nothing left over).
export async function allocateByWeights(
    versionId: string,
    manager: RawLine,
    partners: readonly RawLine[],
    weights: readonly number[],
): Promise<void> {
    await gql(
        'director',
        `mutation($i: SalesPlanAllocationInput!) { allocateSalesPlanLine(input: $i) { id } }`,
        {
            i: {
                versionId,
                parentLineId: manager.id,
                method: 'weights',
                reserveAmount: 0,
                figures: partners.map((p, i) => ({ lineId: p.id, value: weights[i] })),
            },
        },
    );
}

export async function removeLines(
    versionId: string,
    parentLineId: string,
    lineIds: readonly string[],
): Promise<void> {
    await gql(
        'director',
        `mutation($v: ID!, $p: ID!, $r: [ID!]!) {
            changeSalesPlanLinesUnder(versionId: $v, parentLineId: $p, upserts: [], removeLineIds: $r) { id }
        }`,
        { v: versionId, p: parentLineId, r: lineIds },
    );
}

export async function revise(planId: string, justification: string): Promise<string> {
    const data = await gql<{ reviseSalesPlan: { id: string } }>(
        'director',
        'mutation($p: ID!, $j: String) { reviseSalesPlan(planId: $p, justification: $j) { id } }',
        { p: planId, j: justification },
    );
    return data.reviseSalesPlan.id;
}

export async function cancelDraft(versionId: string): Promise<void> {
    await gql('director', 'mutation($v: ID!) { cancelSalesPlanDraft(versionId: $v) { id } }', {
        v: versionId,
    });
}
