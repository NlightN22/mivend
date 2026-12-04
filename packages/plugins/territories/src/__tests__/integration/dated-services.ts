import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { EffectiveDateService } from '../../effective-date.service';
import { PlanPeriodPort } from '../../plan-period.port';
import type { ProductRulesService } from '../../product/product-rules.service';
import type { ProductRuleInput } from '../../product/product-rule-types';
import type { TerritoryFillService } from '../../territory-fill.service';
import type { TerritoryMemberService } from '../../territory-member.service';
import type { TerritoryTransferService } from '../../territory-transfer.service';
import type { TerritoryWriteService } from '../../territory-write.service';
import type { CreateTransferInput } from '../../transfer-types';
import type { CreateTerritoryInput, TerritoryFillCriteria } from '../../types';

type Ctx = RequestContext;
type Page = { take?: number | null; skip?: number | null };

// Test seam: history is set up by running one real writer with the policy pinned to a day.
export class PinnedDates extends EffectiveDateService {
    private readonly pinned = new AsyncLocalStorage<string>();

    on<T>(day: string | undefined, work: () => Promise<T>): Promise<T> {
        return day ? this.pinned.run(day, work) : work();
    }

    override today(): string {
        return this.pinned.getStore() ?? super.today();
    }

    override async boundary(ctx: Ctx, territoryIds: readonly number[]): Promise<string> {
        return this.pinned.getStore() ?? super.boundary(ctx, territoryIds);
    }
}

export function pinnedDates(
    connection: TransactionalConnection,
    planEnd: () => string | null,
): PinnedDates {
    const port = new PlanPeriodPort();
    port.register({ latestApprovedEnd: async () => planEnd() });
    return new PinnedDates(connection, port);
}

type Members = TerritoryMemberService;
type Write = TerritoryWriteService;
type Rules = ProductRulesService;
type Fill = TerritoryFillService;
type Transfers = TerritoryTransferService;
type Result<S, K extends keyof S> = S[K] extends (...args: never[]) => infer R ? R : never;

export interface DatedMembers extends Pick<Members, 'nextEffectiveDate'> {
    add(c: Ctx, t: number, ids: readonly number[], day?: string): Result<Members, 'add'>;
    close(c: Ctx, t: number, ids: readonly number[], day?: string): Result<Members, 'close'>;
}

export const datedMembers = (d: PinnedDates, s: Members): DatedMembers => ({
    add: (c, t, ids, day) => d.on(day, () => s.add(c, t, ids)),
    close: (c, t, ids, day) => d.on(day, () => s.close(c, t, ids)),
    nextEffectiveDate: s.nextEffectiveDate.bind(s),
});

export interface DatedWrite extends Pick<
    Write,
    'setHead' | 'assigneeCandidates' | 'headCandidates'
> {
    create(c: Ctx, input: CreateTerritoryInput & { validFrom?: string }): Result<Write, 'create'>;
    setAssignee(c: Ctx, t: number, a: string, day?: string): Result<Write, 'setAssignee'>;
}

export const datedWrite = (d: PinnedDates, s: Write): DatedWrite => ({
    create: (c, input) => d.on(input.validFrom, () => s.create(c, input)),
    setAssignee: (c, t, a, day) => d.on(day, () => s.setAssignee(c, t, a)),
    setHead: s.setHead.bind(s),
    assigneeCandidates: s.assigneeCandidates.bind(s),
    headCandidates: s.headCandidates.bind(s),
});

type ListArgs = Parameters<Rules['previewList']>[3] & { validFrom?: string };

export interface DatedRules extends Pick<Rules, 'list'> {
    preview(
        c: Ctx,
        t: number,
        rules: readonly ProductRuleInput[],
        day?: string,
    ): Result<Rules, 'preview'>;
    previewList(
        c: Ctx,
        t: number,
        rules: readonly ProductRuleInput[],
        args: ListArgs,
    ): Result<Rules, 'previewList'>;
    set(c: Ctx, t: number, rules: readonly ProductRuleInput[], day?: string): Result<Rules, 'set'>;
}

export const datedRules = (d: PinnedDates, s: Rules): DatedRules => ({
    list: s.list.bind(s),
    preview: (c, t, rules, day) => d.on(day, () => s.preview(c, t, rules)),
    previewList: (c, t, rules, args) =>
        d.on(args.validFrom, () => s.previewList(c, t, rules, args)),
    set: (c, t, rules, day) => d.on(day, () => s.set(c, t, rules)),
});

export interface DatedFill {
    preview(
        c: Ctx,
        t: number,
        criteria: TerritoryFillCriteria,
        page: Page,
        day?: string,
    ): Result<Fill, 'preview'>;
    confirm(
        c: Ctx,
        t: number,
        criteria: TerritoryFillCriteria,
        count: number,
        day?: string,
    ): Result<Fill, 'confirm'>;
}

export const datedFill = (d: PinnedDates, s: Fill): DatedFill => ({
    preview: (c, t, criteria, page, day) => d.on(day, () => s.preview(c, t, criteria, page)),
    confirm: (c, t, criteria, count, day) => d.on(day, () => s.confirm(c, t, criteria, count)),
});

export interface DatedTransfers extends Pick<Transfers, 'preview' | 'submit' | 'cancel'> {
    create(
        c: Ctx,
        input: CreateTransferInput & { effectiveDate?: string },
    ): Result<Transfers, 'create'>;
}

export const datedTransfers = (d: PinnedDates, s: Transfers): DatedTransfers => ({
    preview: s.preview.bind(s),
    create: (c, input) => d.on(input.effectiveDate, () => s.create(c, input)),
    submit: s.submit.bind(s),
    cancel: s.cancel.bind(s),
});
