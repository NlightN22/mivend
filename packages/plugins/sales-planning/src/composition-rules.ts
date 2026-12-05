import { customerOutsideComposition, customerRepeated } from './composition-errors';
import type { PlanSnapshot } from './types';

// New customer lines of a territory plan stay inside the frozen members; lines it already has are left alone.
export function assertMembersOnly(
    snapshot: PlanSnapshot | null,
    existing: ReadonlyArray<{ kind: string; subjectId: string }>,
    incoming: ReadonlyArray<{ kind: string; subjectId: string }>,
): void {
    if (!snapshot?.members) return;
    const allowed = new Set(snapshot.members);
    for (const line of existing) if (line.kind === 'customer') allowed.add(line.subjectId);
    if (incoming.some(line => line.kind === 'customer' && !allowed.has(line.subjectId))) {
        throw customerOutsideComposition();
    }
}

type CustomerLine = { kind: string; subjectId: string; metric: string };

// A repeated customer is counted twice in the fact. Repeats already among the kept lines stay editable and removable.
export function assertCustomersOnce(
    snapshot: PlanSnapshot | null,
    kept: readonly CustomerLine[],
    added: readonly CustomerLine[],
): void {
    if (!snapshot?.territory) return;
    const keyOf = (line: CustomerLine): string => `${line.metric}|${line.subjectId}`;
    const seen = new Set(kept.filter(line => line.kind === 'customer').map(keyOf));
    for (const line of added) {
        if (line.kind !== 'customer') continue;
        if (seen.has(keyOf(line))) throw customerRepeated();
        seen.add(keyOf(line));
    }
}

// The customers whose ranges a version freezes: its members and the customer lines it kept from before.
export function frozenCustomers(
    snapshot: PlanSnapshot,
    lines: ReadonlyArray<{ kind: string; subjectId: string }>,
): string[] {
    const own = lines.filter(line => line.kind === 'customer').map(line => line.subjectId);
    return [...new Set([...(snapshot.members ?? []), ...own])];
}

export function sameComposition(
    frozen: PlanSnapshot,
    live: Pick<PlanSnapshot, 'head' | 'assignee' | 'members'>,
): boolean {
    const person = (p: PlanSnapshot['head'] | null): string =>
        p ? `${p.administratorId}:${p.erpId ?? ''}` : '';
    const members = (list: readonly string[] | undefined): string =>
        JSON.stringify([...(list ?? [])].sort());
    return (
        person(frozen.head) === person(live.head) &&
        person(frozen.assignee) === person(live.assignee) &&
        members(frozen.members) === members(live.members)
    );
}
