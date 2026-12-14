import {
    EntityNotFoundError,
    ForbiddenError,
    UserInputError,
    type RequestContext,
} from '@vendure/core';
import type { Repository } from 'typeorm';

import type { SalesPlanLine } from './entities/sales-plan-line.entity';
import type { SalesPlanVersion } from './entities/sales-plan-version.entity';
import type { LineAccess } from './line-scope';
import type { LineDraft } from './line-tree';

export interface LineChangeArgs {
    lineId: string;
    targetAmount?: number | null;
    amount?: number | null;
}

export interface LineUpsertArgs {
    lineId?: string | null;
    key?: string | null;
    parentLineId?: string | null;
    parentKey?: string | null;
    kind: LineDraft['kind'];
    subjectId: string;
    metric: string;
    targetAmount?: number | null;
    proposalAmount?: number | null;
    amount?: number | null;
}

export type LineInputArgs = Omit<LineDraft, 'parentKey' | 'proposalAmount'> & {
    parentKey?: string | null;
    proposalAmount?: number | null;
};

export interface Locked {
    version: SalesPlanVersion;
    lines: SalesPlanLine[];
    access: LineAccess;
    // Lines of a submitted or an approved part, the anchor included.
    locked: Set<number>;
    repo: Repository<SalesPlanLine>;
    // The transaction the plan lock is held in.
    ctx: RequestContext;
}

export function assertOpen(locked: ReadonlySet<number>, ids: readonly number[]): void {
    if (ids.some(id => locked.has(id))) {
        throw new UserInputError('The line belongs to a part that is submitted or approved');
    }
}

export function subtreeOf(
    lines: readonly SalesPlanLine[],
    from: readonly number[],
    withSelf: boolean,
): Set<number> {
    const children = new Map<number, number[]>();
    for (const line of lines) {
        if (line.parentLineId === null) continue;
        children.set(line.parentLineId, [
            ...(children.get(line.parentLineId) ?? []),
            line.id as number,
        ]);
    }
    const seen = new Set<number>();
    const stack = withSelf ? [...from] : from.flatMap(id => children.get(id) ?? []);
    while (stack.length > 0) {
        const id = stack.pop() as number;
        if (seen.has(id)) continue;
        seen.add(id);
        stack.push(...(children.get(id) ?? []));
    }
    return seen;
}

export const isMinorUnits = (value: number): boolean => Number.isSafeInteger(value) && value >= 0;
export const draftOf = (line: SalesPlanLine): LineDraft => ({
    key: String(line.id),
    parentKey: line.parentLineId === null ? null : String(line.parentLineId),
    kind: line.kind,
    subjectId: line.subjectId,
    metric: line.metric,
    targetAmount: line.targetAmount,
    proposalAmount: line.proposalAmount,
    amount: line.amount,
});

// An `ID` of a GraphQL input arrives decoded as a number, so the key is normalized here.
export function visibleLine(
    byId: ReadonlyMap<string, SalesPlanLine>,
    access: LineAccess,
    lineId: string,
): SalesPlanLine {
    const line = byId.get(String(lineId));
    if (!line || !access.visible.has(line.id as number)) {
        throw new EntityNotFoundError('SalesPlanLine', lineId);
    }
    return line;
}

// A new line hangs under another new line (parentKey), an existing line below the target (parentLineId), or the target.
export function parentKeyOf(
    upsert: LineUpsertArgs,
    targetLineId: number,
    byId: ReadonlyMap<string, SalesPlanLine>,
    access: LineAccess,
    below: ReadonlySet<number>,
    doomed: ReadonlySet<number>,
    newKeys: ReadonlySet<string>,
    locked: ReadonlySet<number>,
): string {
    if (upsert.parentKey) {
        const key = `new:${upsert.parentKey}`;
        if (!newKeys.has(key)) throw new UserInputError('Unknown parent key');
        return key;
    }
    const parent = upsert.parentLineId
        ? visibleLine(byId, access, upsert.parentLineId)
        : byId.get(String(targetLineId));
    const id = parent?.id as number;
    if (!parent || (id !== targetLineId && !below.has(id)) || doomed.has(id)) {
        throw new ForbiddenError();
    }
    if (!access.attachable.has(id)) throw new ForbiddenError();
    assertOpen(locked, [id]);
    return String(id);
}
