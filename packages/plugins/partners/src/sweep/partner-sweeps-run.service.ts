import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';

import { PartnerEmptySweepService } from '../empty/partner-empty-sweep.service';
import { PartnerInactiveLinksSweepService } from '../partner-inactive-links-sweep.service';
import { PartnerSweepGuardService } from './partner-sweep-guard.service';
import {
    collectPages,
    stopReason,
    type HeldPartner,
    type SweepLimits,
} from './partner-sweeps-plan';

export interface SweepsOptions {
    live: boolean;
    only?: 'links' | 'empty';
    limits: SweepLimits;
}

export interface SweepsReport {
    mode: 'dry-run' | 'live';
    links: { scanned: number; closed: number; changedMeanwhile: number; total: number };
    empty: {
        scanned: number;
        deactivated: number;
        task: number;
        hasLink: number;
        skipped: number;
        total: number;
    };
    workTasksQueued: number;
    errors: string[];
    held: HeldPartner[];
    stopped: false | string;
}

interface DryEmpty {
    scanned: number;
    deactivated: number[];
    task: number;
    hasLink: number;
    skipped: number;
}

const ZERO_EMPTY = { scanned: 0, deactivated: 0, task: 0, hasLink: 0, skipped: 0, total: 0 };

// One implementation for the two sweep mutations' services: a dry-run phase, the stop rules, then the live writes.
@Injectable()
export class PartnerSweepsRunService {
    constructor(
        private readonly links: PartnerInactiveLinksSweepService,
        private readonly empty: PartnerEmptySweepService,
        private readonly guard: PartnerSweepGuardService,
    ) {}

    async run(ctx: RequestContext, options: SweepsOptions): Promise<SweepsReport> {
        const withLinks = options.only !== 'empty';
        const withEmpty = options.only !== 'links';
        const report: SweepsReport = {
            mode: options.live ? 'live' : 'dry-run',
            links: { scanned: 0, closed: 0, changedMeanwhile: 0, total: 0 },
            empty: { ...ZERO_EMPTY },
            workTasksQueued: 0,
            errors: [],
            held: [],
            stopped: false,
        };
        const linkIds = withLinks ? await this.listLinks(ctx) : [];
        const dryEmpty = withEmpty ? await this.dryEmpty(ctx) : null;
        report.links.scanned = report.links.total = linkIds.length;
        if (dryEmpty) this.fillEmpty(report, dryEmpty);

        const emptied = withLinks && withEmpty ? await this.guard.emptiedBy(ctx, linkIds) : [];
        const partnerIds = [...new Set([...(dryEmpty?.deactivated ?? []), ...emptied])];
        report.stopped = await this.checkStop(ctx, linkIds, partnerIds, options.limits);
        if (report.stopped) return report;
        report.held = await this.guard.held(ctx, partnerIds);
        if (!options.live) return report;

        if (withLinks) await this.closeLinks(ctx, report, this.heldIds(report));
        if (!withEmpty) return report;
        const fresh = await this.dryEmpty(ctx);
        const known = new Set(this.heldIds(report));
        const late = await this.guard.held(
            ctx,
            fresh.deactivated.filter(id => !known.has(id)),
        );
        report.held.push(...late);
        await this.sweepEmpty(ctx, report, this.heldIds(report));
        return report;
    }

    private heldIds(report: SweepsReport): number[] {
        return report.held.map(h => h.partnerId);
    }

    private async listLinks(ctx: RequestContext): Promise<number[]> {
        const pages = await collectPages(async cursor => {
            const r = await this.links.run(ctx, { dryRun: true, afterCounterpartyId: cursor });
            return { ...r, nextCursor: r.nextAfterCounterpartyId };
        });
        return pages.flatMap(p => p.counterpartyIds);
    }

    private async dryEmpty(ctx: RequestContext): Promise<DryEmpty> {
        const pages = await collectPages(async cursor => {
            const r = await this.empty.run(ctx, { dryRun: true, afterPartnerId: cursor });
            return { ...r, nextCursor: r.nextAfterPartnerId };
        });
        const out: DryEmpty = { scanned: 0, deactivated: [], task: 0, hasLink: 0, skipped: 0 };
        for (const page of pages) {
            out.scanned += page.scanned;
            out.task += page.tasks;
            out.hasLink += page.hasLink;
            out.skipped += page.skipped;
            for (const row of page.partners)
                if (row.decision === 'deactivated') out.deactivated.push(row.partnerId);
        }
        return out;
    }

    private fillEmpty(report: SweepsReport, dry: DryEmpty): void {
        report.empty = {
            scanned: dry.scanned,
            deactivated: dry.deactivated.length,
            task: dry.task,
            hasLink: dry.hasLink,
            skipped: dry.skipped,
            total: dry.scanned,
        };
    }

    private async checkStop(
        ctx: RequestContext,
        linkIds: number[],
        partnerIds: number[],
        limits: SweepLimits,
    ): Promise<false | string> {
        const counts = { links: linkIds.length, partners: partnerIds.length };
        const active = await this.guard.activeAmong(ctx, linkIds);
        return stopReason({ ...counts, activeLinkCounterparties: active }, limits) ?? false;
    }

    private async closeLinks(
        ctx: RequestContext,
        report: SweepsReport,
        exclude: number[],
    ): Promise<void> {
        const pages = await collectPages(async cursor => {
            const r = await this.links.run(ctx, {
                dryRun: false,
                afterCounterpartyId: cursor,
                via: 'partner-sweeps script',
                excludePartnerIds: exclude,
            });
            return { ...r, nextCursor: r.nextAfterCounterpartyId };
        });
        for (const page of pages) {
            report.links.closed += page.closed;
            report.links.changedMeanwhile += page.changedMeanwhile;
        }
    }

    private async sweepEmpty(
        ctx: RequestContext,
        report: SweepsReport,
        exclude: number[],
    ): Promise<void> {
        const pages = await collectPages(async cursor => {
            const r = await this.empty.run(ctx, {
                dryRun: false,
                afterPartnerId: cursor,
                excludePartnerIds: exclude,
            });
            return { ...r, nextCursor: r.nextAfterPartnerId };
        });
        const sum = (pick: (p: (typeof pages)[number]) => number): number =>
            pages.reduce((n, p) => n + pick(p), 0);
        report.empty = {
            scanned: sum(p => p.scanned),
            deactivated: sum(p => p.deactivated),
            task: sum(p => p.tasks),
            hasLink: sum(p => p.hasLink),
            skipped: sum(p => p.skipped),
            total: sum(p => p.scanned),
        };
        report.workTasksQueued = report.empty.task;
    }
}
