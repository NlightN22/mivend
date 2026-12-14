import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ContractCommitment } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerCommitment } from '../../entities/partner-commitment.entity';
import { PartnerCommitmentPart } from '../../entities/partner-commitment-part.entity';
import type { WarnedCommitment } from '../../commitment/partner-commitment-warning.service';
import {
    contractOf,
    createCommitmentKit,
    share,
    type CommitmentKit,
} from './partner-commitment-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: commitments through merge, split and move, and writers racing them.
let f: PartnerFixture;
let kit: CommitmentKit;
let partnerId: number;
let first: { counterparty: number; contract: number };
let second: { counterparty: number; contract: number };

beforeAll(async () => {
    f = await createPartnerFixture('partner_commitment_transfer');
    kit = await createCommitmentKit(f);
});
beforeEach(async () => {
    await f.reset();
    const own = await f.counterparty('first');
    partnerId = await partner(own, 'P');
    const other = await f.counterparty('second');
    await f.links.link(f.ctx, partnerId, other);
    first = { counterparty: own, contract: await contractOf(f, own) };
    second = { counterparty: other, contract: await contractOf(f, other) };
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

async function partner(counterpartyId: number, name: string): Promise<number> {
    const created = await f.write.create(f.ctx, {
        counterpartyId: String(counterpartyId),
        name,
        responsibleAdministratorId: '1',
    });
    return Number(created.id);
}

const draft = (owner = partnerId, target = '100'): Promise<PartnerCommitment> =>
    kit.service.create(f.ctx, {
        partnerId: String(owner),
        kind: 'amount',
        currency: 'RUB',
        scope: 'contract',
        target,
        mode: 'target',
        validFrom: '2027-01-01',
        validTo: '2027-12-31',
    });

const save = (
    id: unknown,
    expectedVersion: number,
    parts: ReturnType<typeof share>[],
): Promise<PartnerCommitment> =>
    kit.service.saveDistribution(f.ctx, {
        id: String(id),
        expectedVersion,
        parts,
        reason: 'agreed',
    });

async function effective(): Promise<PartnerCommitment> {
    const header = await draft();
    await save(header.id, 1, [share(first, '60'), share(second, '40')]);
    return kit.service.activate(f.ctx, String(header.id), 2, 'start');
}

const headers = (): Promise<PartnerCommitment[]> =>
    f.dataSource.getRepository(PartnerCommitment).find({ order: { id: 'ASC' } });
const signed = (): Promise<ContractCommitment[]> =>
    f.dataSource.getRepository(ContractCommitment).find({ order: { contractId: 'ASC' } });
const warned = async (owner: number): Promise<WarnedCommitment[]> =>
    kit.warnings.attach(
        f.ctx,
        owner,
        await f.dataSource
            .getRepository(PartnerCommitment)
            .find({ where: { partnerId: owner }, order: { id: 'ASC' } }),
    );

// Holds the partner row so the structure operation is parked with its locks when the rival starts.
async function parked<T>(
    operation: () => Promise<unknown>,
    rival: () => Promise<T>,
): Promise<[PromiseSettledResult<unknown>, PromiseSettledResult<T>]> {
    const pause = (): Promise<unknown> => new Promise(resolve => setTimeout(resolve, 400));
    const holder = f.dataSource.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    await holder.query('SELECT id FROM partner WHERE id = $1 FOR UPDATE', [partnerId]);
    const running = operation();
    await pause();
    const other = rival();
    await pause();
    await holder.commitTransaction();
    await holder.release();
    return Promise.allSettled([running, other]);
}

describe('partner commitments through structure operations', () => {
    it('merge gives the survivor every commitment with its history and leaves contracts alone', async () => {
        const header = await effective();
        const extra = await draft();
        const survivorCp = await f.counterparty('survivor');
        const survivor = await partner(survivorCp, 'S');
        const own = await draft(survivor);
        const before = await signed();

        await f.structure.mergePartners(f.ctx, partnerId, survivor, 'one client');

        const rows = await headers();
        expect(rows.map(r => [Number(r.id), r.partnerId, r.version])).toEqual([
            [Number(header.id), survivor, 4],
            [Number(extra.id), survivor, 2],
            [Number(own.id), survivor, 1],
        ]);
        expect(rows[0].lineage).toEqual([{ partnerId, until: expect.any(String) }]);
        expect(await signed()).toEqual(before);
        const counted = await kit.access.factLinks(f.ctx, rows[0]);
        expect([...new Set(counted.map(l => l.counterpartyId))].sort()).toEqual(
            [first.counterparty, second.counterparty, survivorCp].sort(),
        );
    });

    it('split carries the signed parts and leaves the source target short, with a warning', async () => {
        const header = await effective();
        const untouched = await draft();
        await save(untouched.id, 1, [share(second, '40')]);
        const before = await signed();

        const created = await f.structure.splitPartner(
            f.ctx,
            partnerId,
            [second.counterparty],
            'New',
            'independent purchasing',
        );

        const [source, stays, carried] = await headers();
        expect(source).toMatchObject({ partnerId, target: '100.000', version: 4 });
        expect(stays).toMatchObject({ partnerId, version: 2 });
        expect(carried).toMatchObject({
            partnerId: Number(created.id),
            target: '40.000',
            status: 'effective',
            carriedFromNumber: header.number,
        });
        const after = await signed();
        expect(after).toEqual([
            expect.objectContaining({ id: before[0].id, partnerCommitmentId: Number(header.id) }),
            expect.objectContaining({
                id: before[1].id,
                partnerCommitmentId: Number(carried.id),
                target: before[1].target,
                isActive: true,
            }),
        ]);
        const moved = await f.dataSource
            .getRepository(PartnerCommitmentPart)
            .findBy({ partnerCommitmentId: Number(carried.id) });
        expect(moved.map(p => p.counterpartyId)).toEqual([
            second.counterparty,
            second.counterparty,
        ]);
        expect((await warned(partnerId))[0].warnings?.underDistributed).toBe(true);
        expect((await warned(Number(created.id)))[0].warnings).toEqual({
            overlapsNumbers: [],
            underDistributed: false,
        });
    });

    it('move to a partner with the same commitment shows both and resolves nothing', async () => {
        await effective();
        const otherCp = await f.counterparty('other');
        const other = await partner(otherCp, 'O');
        const side = { counterparty: otherCp, contract: await contractOf(f, otherCp) };
        const theirs = await draft(other, '10');
        await save(theirs.id, 1, [share(side, '10')]);
        await kit.service.activate(f.ctx, String(theirs.id), 2, 'start');

        await f.structure.moveCounterparty(f.ctx, second.counterparty, other, 'reassigned');

        const rows = await warned(other);
        expect(rows.map(r => r.target)).toEqual(['10.000', '40.000']);
        expect(rows.map(r => r.warnings?.overlapsNumbers)).toEqual([
            [rows[1].number],
            [rows[0].number],
        ]);
    });

    it('refuses a writer that waited behind a split, keeping one owner per part', async () => {
        const header = await effective();
        const [split, writer] = await parked(
            () => f.structure.splitPartner(f.ctx, partnerId, [second.counterparty], 'New', 'split'),
            () => save(header.id, 3, [share(first, '60'), share(second, '90')]),
        );
        expect(split.status).toBe('fulfilled');
        expect(writer.status).toBe('rejected');
        const rows = await headers();
        expect(rows.map(r => r.target)).toEqual(['100.000', '40.000']);
        expect((await signed()).map(r => [r.target, r.partnerCommitmentId, r.isActive])).toEqual([
            ['60.000', Number(header.id), true],
            ['40.000', Number(rows[1].id), true],
        ]);
    });

    it('never creates a commitment on a partner that a merge is retiring', async () => {
        const survivor = await partner(await f.counterparty('survivor'), 'S');
        const [merge, create] = await parked(
            () => f.structure.mergePartners(f.ctx, partnerId, survivor, 'one client'),
            () => draft(),
        );
        expect(merge.status).toBe('fulfilled');
        expect(create.status).toBe('rejected');
        expect(await headers()).toHaveLength(0);
    });
});
