import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CommitmentShortfallSummary } from '@mivend/plugin-commitment-tracking';
import { dropTestSchema } from 'shared';

import { PartnerCommitmentSummaryService } from '../../partner-commitment-summary.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres for the partner, link, scope and coverage reads; the counterparty summary is a double (its own int test covers the SQL).
let f: PartnerFixture;
let service: PartnerCommitmentSummaryService;
let withCommitments: Set<string>;

beforeAll(async () => {
    f = await createPartnerFixture('partners_commitments');
    const summaries = {
        summarize: async (_ctx: unknown, ids: string[]): Promise<CommitmentShortfallSummary[]> =>
            ids
                .filter(id => withCommitments.has(id))
                .map(id => ({
                    counterpartyId: id,
                    worstState: 'BEHIND',
                    worstRatio: '0.6',
                    counts: {
                        grace: 0,
                        onTrack: 0,
                        behind: 1,
                        critical: 0,
                        unreachable: 0,
                        unknown: 0,
                    },
                    evaluatedAt: new Date('2026-12-10T05:30:00Z'),
                })),
    };
    service = new PartnerCommitmentSummaryService(f.connection, f.read, summaries as never);
});
beforeEach(async () => {
    await f.reset();
    withCommitments = new Set();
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

    it('answers nothing for a partner outside the caller partner scope', async () => {
        const a = await partnerOf('A');
        withCommitments = new Set(a.counterparties.map(String));
        f.state.scope = { kind: 'own', administratorId: 99 };
        expect(await service.summarize(f.ctx, [a.id])).toEqual([]);
    });

    it('refuses more than 50 partners', async () => {
        const ids = Array.from({ length: 51 }, (_, i) => i + 1);
        await expect(service.summarize(f.ctx, ids)).rejects.toMatchObject({
            extensions: { code: 'QUERY_TOO_LARGE' },
        });
    });
});
