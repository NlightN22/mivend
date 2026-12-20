import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CommitmentShortfallSummary } from '@mivend/plugin-commitment-tracking';
import { dropTestSchema } from 'shared';

import { PartnerCommitmentSummaryService } from '../../partner-commitment-summary.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres for the partner, link, scope and coverage reads; the counterparty summary is a double (its own int test covers the SQL).
let f: PartnerFixture;
let service: PartnerCommitmentSummaryService;
let withCommitments: Set<string>;
let stateOf: Map<string, 'UNKNOWN' | 'ON_TRACK'>;

beforeAll(async () => {
    f = await createPartnerFixture('partners_commitments');
    const summaries = {
        summarize: async (_ctx: unknown, ids: string[]): Promise<CommitmentShortfallSummary[]> =>
            ids
                .filter(id => withCommitments.has(id))
                .map(id => {
                    const state = stateOf.get(id);
                    const counts = {
                        grace: 0,
                        onTrack: state === 'ON_TRACK' ? 1 : 0,
                        behind: state ? 0 : 1,
                        critical: 0,
                        unreachable: 0,
                        unknown: state === 'UNKNOWN' ? 1 : 0,
                    };
                    return {
                        hasLeftOut: false,
                        counterpartyId: id,
                        worstState: state ?? 'BEHIND',
                        worstRatio: state ? null : '0.6',
                        counts,
                        evaluatedAt: new Date('2026-12-10T05:30:00Z'),
                    };
                }),
    };
    service = new PartnerCommitmentSummaryService(f.connection, f.read, summaries as never);
});
beforeEach(async () => {
    await f.reset();
    withCommitments = new Set();
    stateOf = new Map();
    f.state.scope = { kind: 'all' };
    f.state.hiddenCounterparties = [];
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function partnerOf(
    name: string,
    extra = 0,
): Promise<{ id: number; counterparties: number[] }> {
    const own = await f.counterparty(`${name} own`);
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(own),
        name,
        responsibleAdministratorId: '1',
    });
    const counterparties = [own];
    for (let i = 0; i < extra; i++) {
        const more = await f.counterparty(`${name} ${i}`);
        await f.links.link(f.ctx, Number(created.id), more);
        counterparties.push(more);
    }
    return { id: Number(created.id), counterparties };
}

describe('PartnerCommitmentSummaryService on real Postgres', () => {
    it('rolls up the open counterparties of each partner and leaves a commitment-free partner out', async () => {
        const a = await partnerOf('A', 1);
        const b = await partnerOf('B');
        withCommitments = new Set(a.counterparties.map(String));
        const rows = await service.summarize(f.ctx, [a.id, b.id]);
        expect(rows.map(r => r.partnerId)).toEqual([a.id]);
        expect(rows[0]).toMatchObject({
            worstState: 'BEHIND',
            counterpartiesWithCommitments: 2,
            counterpartiesVisible: 2,
            partiallyVisible: false,
        });
    });

    it('marks a partner partially visible when a counterparty is hidden from the caller', async () => {
        const a = await partnerOf('A', 1);
        withCommitments = new Set(a.counterparties.map(String));
        f.state.hiddenCounterparties = [a.counterparties[1]];
        const [row] = await service.summarize(f.ctx, [a.id]);
        expect(row).toMatchObject({
            counterpartiesWithCommitments: 1,
            counterpartiesVisible: 1,
            partiallyVisible: true,
        });
    });

    it('does not mark a partner partially visible for an inactive linked counterparty the caller may see', async () => {
        const a = await partnerOf('A', 1);
        withCommitments = new Set(a.counterparties.map(String));
        await f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [
            a.counterparties[1],
        ]);
        const [row] = await service.summarize(f.ctx, [a.id]);
        expect(row).toMatchObject({ counterpartiesVisible: 2, partiallyVisible: false });
    });

    it('answers nothing for a partner outside the caller partner scope', async () => {
        const a = await partnerOf('A');
        withCommitments = new Set(a.counterparties.map(String));
        f.state.scope = { kind: 'own', administratorId: 99 };
        expect(await service.summarize(f.ctx, [a.id])).toEqual([]);
    });

    it('keeps a commitment without a fact as UNKNOWN and never lets it read as ON_TRACK', async () => {
        const gap = await partnerOf('Gap');
        const mixed = await partnerOf('Mixed', 1);
        withCommitments = new Set([...gap.counterparties, ...mixed.counterparties].map(String));
        stateOf.set(String(gap.counterparties[0]), 'UNKNOWN');
        stateOf.set(String(mixed.counterparties[0]), 'UNKNOWN');
        stateOf.set(String(mixed.counterparties[1]), 'ON_TRACK');
        const rows = await service.summarize(f.ctx, [gap.id, mixed.id]);
        const byPartner = new Map(rows.map(r => [r.partnerId, r]));
        expect(byPartner.get(gap.id)).toMatchObject({ worstState: 'UNKNOWN' });
        expect(byPartner.get(gap.id)!.counts).toMatchObject({ unknown: 1, onTrack: 0 });
        expect(byPartner.get(mixed.id)).toMatchObject({ worstState: 'UNKNOWN' });
        expect(byPartner.get(mixed.id)!.counts).toMatchObject({ unknown: 1, onTrack: 1 });
    });

    it('answers only the partner with a visible live commitment among visible, empty and hidden-only partners', async () => {
        const live = await partnerOf('Live', 1);
        const empty = await partnerOf('Empty');
        const hiddenOnly = await partnerOf('Hidden only', 1);
        withCommitments = new Set([
            String(live.counterparties[1]),
            String(hiddenOnly.counterparties[1]),
        ]);
        f.state.hiddenCounterparties = [hiddenOnly.counterparties[1]];
        const rows = await service.summarize(f.ctx, [live.id, empty.id, hiddenOnly.id]);
        expect(rows.map(r => r.partnerId)).toEqual([live.id]);
        expect(rows[0]).toMatchObject({
            worstCounterpartyId: String(live.counterparties[1]),
            counterpartiesWithCommitments: 1,
            counterpartiesVisible: 2,
            partiallyVisible: false,
        });
    });

    it('gives a partially visible partner only the figures of the visible counterparties and no hidden count', async () => {
        const a = await partnerOf('A', 1);
        withCommitments = new Set(a.counterparties.map(String));
        f.state.hiddenCounterparties = [a.counterparties[1]];
        const [row] = await service.summarize(f.ctx, [a.id]);
        expect(row.counts).toMatchObject({ behind: 1, unknown: 0 });
        expect(row.worstCounterpartyId).toBe(String(a.counterparties[0]));
        expect(Object.keys(row).filter(k => /hidden/i.test(k))).toEqual([]);
    });

    it('refuses more than 50 partners', async () => {
        const ids = Array.from({ length: 51 }, (_, i) => i + 1);
        await expect(service.summarize(f.ctx, ids)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE' },
        });
    });
});
