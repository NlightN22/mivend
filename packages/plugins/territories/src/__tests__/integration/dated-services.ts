import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestContext } from '@vendure/core';
import { mirrorPartnerOf, type ProductRuleInput } from 'shared';
import type { DataSource } from 'typeorm';

import { EffectiveDateService } from '../../effective-date.service';
import type { ProductRulesService } from '../../product/product-rules.service';
import type { TerritoryFillService } from '../../territory-fill.service';
import type { PartnerTerritoryMember } from '../../entities/partner-territory-member.entity';
import type { PartnerTerritoryMemberService } from '../../partner-territory/partner-territory-member.service';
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
}

type Members = PartnerTerritoryMemberService;
type Write = TerritoryWriteService;
type Rules = ProductRulesService;
type Fill = TerritoryFillService;
type Transfers = TerritoryTransferService;
type Result<S, K extends keyof S> = S[K] extends (...args: never[]) => infer R ? R : never;

// Counterparty-keyed seam over the partner writer: each counterparty stands for its mirror partner.
export interface DatedMembers {
    add(c: Ctx, t: number, ids: readonly number[], day?: string): Promise<PartnerTerritoryMember[]>;
    close(
        c: Ctx,
        t: number,
        ids: readonly number[],
        day?: string,
    ): Promise<PartnerTerritoryMember[]>;
}

export const datedMembers = (d: PinnedDates, s: Members, db: DataSource): DatedMembers => {
    const partners = (ids: readonly number[]): Promise<number[]> =>
        Promise.all(ids.map(id => mirrorPartnerOf(db, id)));
    return {
        add: (c, t, ids, day) => d.on(day, async () => s.add(c, t, await partners(ids))),
        close: (c, t, ids, day) => d.on(day, async () => s.close(c, t, await partners(ids))),
    };
};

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
        input: Omit<CreateTransferInput, 'partnerIds'> & {
            counterpartyIds: Array<number | string>;
            effectiveDate?: string;
        },
    ): Result<Transfers, 'create'>;
}

export const datedTransfers = (d: PinnedDates, s: Transfers, db: DataSource): DatedTransfers => ({
    preview: s.preview.bind(s),
    create: (c, { counterpartyIds, ...input }) =>
        d.on(input.effectiveDate, async () =>
            s.create(c, {
                ...input,
                partnerIds: (
                    await Promise.all(counterpartyIds.map(id => mirrorPartnerOf(db, Number(id))))
                ).map(String),
            }),
        ),
    submit: s.submit.bind(s),
    cancel: s.cancel.bind(s),
});
