import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerBranchlessWorklistService } from '../../partner-branchless-worklist.service';
import { creditKit } from './credit-init-kit';
import { setOwner } from './partner-owner-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the branch-less predicate, the counterparty scope, the partner and manager join, paging.
let f: PartnerFixture;
let worklist: PartnerBranchlessWorklistService;
const kit = creditKit(() => f);

beforeAll(async () => {
    f = await createPartnerFixture('partners_branchless_worklist');
    worklist = new PartnerBranchlessWorklistService(f.counterpartyService);
});
beforeEach(async () => {
    await f.reset();
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const list = (
    args: Parameters<PartnerBranchlessWorklistService['list']>[1] = {},
): ReturnType<PartnerBranchlessWorklistService['list']> => worklist.list(f.ctx, args);
const names = async (): Promise<string[]> => (await list()).items.map(i => i.name);

describe('counterparties without a branch', () => {
    it('lists only active counterparties with no branch, never one that has a branch', async () => {
        await f.counterparty('Without branch');
        const placed = await f.counterparty('With branch');
        await f.dataSource.query(`UPDATE counterparty SET "branchId" = '7' WHERE id = $1`, [
            placed,
        ]);
        const off = await f.counterparty('Switched off');
        await f.dataSource.query(`UPDATE counterparty SET "isActive" = false WHERE id = $1`, [off]);
        expect(await names()).toEqual(['Without branch']);
        expect((await list()).totalItems).toBe(1);
    });

    it('leaves the list once a branch is set', async () => {
        const id = await f.counterparty('Soon placed');
        expect(await names()).toEqual(['Soon placed']);
        await f.dataSource.query(`UPDATE counterparty SET "branchId" = '7' WHERE id = $1`, [id]);
        expect(await names()).toEqual([]);
    });

    it('shows the partner and its responsible manager, empty when there is none', async () => {
        const made = await kit.bare('Partnered');
        await setOwner(f.dataSource, made.partnerId, '5');
        await f.counterparty('Alone');
        const items = (await list()).items;
        const partnered = items.find(i => i.name === 'Partnered')!;
        expect(partnered).toMatchObject({ partnerId: made.partnerId, responsibleName: 'Admin 5' });
        expect(partnered.partnerNumber).not.toBe('');
        expect(items.find(i => i.name === 'Alone')).toMatchObject({
            partnerId: null,
            partnerNumber: '',
            responsibleName: '',
        });
    });

    it('never lists a counterparty the caller cannot see', async () => {
        await f.counterparty('Visible');
        const hidden = await f.counterparty('Hidden');
        f.state.hiddenCounterparties = [hidden];
        expect(await names()).toEqual(['Visible']);
        expect((await list()).totalItems).toBe(1);
    });

    it('filters with the counterparty filter, pages by name and reports the total', async () => {
        for (const name of ['Cc', 'Aa', 'Bb']) await f.counterparty(name);
        expect(
            (await list({ filter: { shortName: { contains: 'b' } } as never })).items.map(
                i => i.name,
            ),
        ).toEqual(['Bb']);
        const page = await list({ take: 2, skip: 1 });
        expect(page.items.map(i => i.name)).toEqual(['Bb', 'Cc']);
        expect(page.totalItems).toBe(3);
        expect((await list({ take: 0 })).items).toEqual([]);
    });
});
