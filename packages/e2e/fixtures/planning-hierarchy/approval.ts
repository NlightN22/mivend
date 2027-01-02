import { spawnSync } from 'child_process';
import { resolve } from 'path';

import { gql, type Who } from './api';

const REPO_ROOT = resolve(__dirname, '../../../..');

// Feeds the result handler of the approvals service what the Work approval.completed event carries; no live Work.
export function settleOpenRequests(versionIds: readonly string[], outcome = 'approved'): number {
    const result = spawnSync(
        'pnpm',
        [
            '--filter',
            'server',
            'exec',
            'ts-node',
            '--transpile-only',
            'src/__tests__/seed-delivery/plan-approval-cli.ts',
        ],
        {
            cwd: REPO_ROOT,
            input: JSON.stringify({ versionIds: versionIds.map(Number), outcome }),
            encoding: 'utf8',
        },
    );
    if (result.status !== 0)
        throw new Error(`Plan approval results failed: ${result.stderr || result.stdout}`);
    const line = result.stdout.trim().split('\n').pop() ?? '{}';
    const out = JSON.parse(line) as { settled: number; reasons?: string[]; waiting?: string[] };
    lastStale = [...(out.reasons ?? []), ...(out.waiting ?? [])];
    return out.settled;
}

let lastStale: string[] = [];

interface Part {
    anchorLineId: string;
    kind: string;
    status: string;
    canSubmit: boolean;
    blockedReason: string | null;
}

async function partsOf(who: Who, versionId: string): Promise<Part[]> {
    const data = await gql<{ salesPlanParts: Part[] }>(
        who,
        `query($v: ID!) {
            salesPlanParts(versionId: $v) { anchorLineId kind status canSubmit blockedReason }
        }`,
        { v: versionId },
    );
    return data.salesPlanParts;
}

export async function describeParts(versionId: string): Promise<string> {
    const lines: string[] = [];
    for (const who of ['manager', 'director'] as const) {
        const parts = await partsOf(who, versionId);
        for (const p of parts)
            lines.push(
                `${who}: ${p.kind} ${p.status} ${p.canSubmit ? 'can submit' : p.blockedReason}`,
            );
    }
    return lines.join('; ');
}

// Bottom-up rounds: everyone submits the parts that can go up, the results are fed in, until nothing can go up.
export async function approveAllParts(versionIds: readonly string[]): Promise<number> {
    let rounds = 0;
    for (;;) {
        let submitted = 0;
        const sent: string[] = [];
        for (const versionId of versionIds) {
            for (const who of ['manager', 'director'] as const) {
                for (const part of await partsOf(who, versionId)) {
                    if (!part.canSubmit || part.status === 'submitted') continue;
                    await gql(
                        who,
                        'mutation($a: ID!) { submitSalesPlanPart(anchorLineId: $a) { id } }',
                        { a: part.anchorLineId },
                    );
                    submitted += 1;
                    sent.push(`${versionId}/${part.anchorLineId}:${part.kind}`);
                }
            }
        }
        if (submitted === 0) return rounds;
        rounds += 1;
        if (rounds > 10)
            throw new Error(
                `approval does not converge, round ${rounds} resubmitted ${sent.join(', ')}; ignored: ${lastStale.join(' | ')}; ${(await Promise.all(versionIds.map(describeParts))).join(' || ')}`,
            );
        const settled = settleOpenRequests(versionIds);
        if (settled < submitted)
            throw new Error(
                `${submitted} parts were submitted but ${settled} requests were open; ignored: ${lastStale.join(' | ')}`,
            );
    }
}
