import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ForbiddenError } from '@vendure/core';
import { CounterpartyErp } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PartnerPopulationPreviewService } from '../../partner-population-preview.service';
import { PartnerPopulationReaderService } from '../../partner-population-reader.service';
import { createPartnerFixture, POPULATION_GROUP, type PartnerFixture } from './partner-fixture';

// Real Postgres: the reader joins counterparty to its mirror and skips counterparties with an open link.
let f: PartnerFixture;
let reader: PartnerPopulationReaderService;
let preview: PartnerPopulationPreviewService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_population');
    const connection = { getRepository: () => f.dataSource.getRepository('Channel') } as never;
    reader = new PartnerPopulationReaderService(connection);
    preview = new PartnerPopulationPreviewService(reader, f.scopes);
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE "counterparty_erp" RESTART IDENTITY');
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const erpIdOf = async (id: number): Promise<string> =>
    (await f.dataSource.query('SELECT "erpId" FROM counterparty WHERE id = $1', [id]))[0].erpId;
const mirror = (erpId: string, name: string, holdingErpId: string | null): Promise<unknown> =>
    f.dataSource
        .getRepository(CounterpartyErp)
        .save({ erpId, name, holdingErpId, holdingName: null } as never);

describe('partner population dry run', () => {
    it('reads every counterparty in pages, with the mirror head, and skips linked ones', async () => {
        const ids: number[] = [];
        for (let i = 0; i < 5; i++) ids.push(await f.counterparty(`Org ${i}`));
        const erp = await Promise.all(ids.map(erpIdOf));
        await mirror(erp[1], 'Org 1 mirror', erp[0]);
        await f.write.create(f.ctx, { counterpartyId: String(ids[4]), name: 'Linked' });
        const { counterparties, alreadyLinked } = await reader.read(f.ctx, POPULATION_GROUP);
        expect(counterparties.map(c => c.erpId)).toEqual(erp.slice(0, 4));
        expect(alreadyLinked).toBe(1);
        expect(counterparties[1]).toMatchObject({ holdingErpId: erp[0], name: 'Org 1 mirror' });
        expect(counterparties[0].holdingErpId).toBeNull();
    });

    it('counts a 1001-member component as tooLarge and keeps partnersToCreate as apply confirms', async () => {
        await f.counterparty('Seed');
        await f.bulkCounterparties(1001, '7799999999');
        const result = await preview.preview(f.ctx, { groupErpId: POPULATION_GROUP, take: 1 });
        expect(result).toMatchObject({ partnersToCreate: 2, tooLarge: 1, writable: 1 });
    });

    it('answers counts and samples and writes nothing', async () => {
        const erp: string[] = [];
        for (let i = 0; i < 4; i++) erp.push(await erpIdOf(await f.counterparty(`Org ${i}`)));
        await mirror(erp[1], 'Org 1', erp[0]);
        await mirror(erp[2], 'Org 2', 'missing');
        const result = await preview.preview(f.ctx, {
            groupErpId: POPULATION_GROUP,
            sizeLimit: 50,
            take: 10,
        });
        expect(result).toMatchObject({
            counterparties: 4,
            alreadyLinked: 0,
            partnersToCreate: 3,
            tooLarge: 0,
            writable: 3,
            singles: 2,
        });
        expect(result.reasonCounts.find(r => r.flag === 'head-missing')?.count).toBe(1);
        expect(result.samples.totalItems).toBe(2);
        expect(result.largest.items[0]).toMatchObject({ size: 2, reasons: ['head-other-tax-id'] });
        expect(await f.dataSource.query('SELECT 1 FROM "partner"')).toEqual([]);
    });

    it('pages the samples with take and skip', async () => {
        for (let i = 0; i < 3; i++) {
            const erp = await erpIdOf(await f.counterparty(`Org ${i}`));
            await mirror(erp, `Org ${i}`, 'missing');
        }
        const page = await preview.preview(f.ctx, {
            groupErpId: POPULATION_GROUP,
            take: 1,
            skip: 1,
        });
        expect(page.samples.totalItems).toBe(3);
        expect(page.samples.items).toHaveLength(1);
    });

    it('refuses a caller below the whole-company scope', async () => {
        f.state.scope = { kind: 'own', administratorId: 1 };
        await expect(
            preview.preview(f.ctx, { groupErpId: POPULATION_GROUP }),
        ).rejects.toBeInstanceOf(ForbiddenError);
        f.state.scope = { kind: 'department', administratorId: 1, teamManagerIds: ['2'] };
        await expect(
            preview.preview(f.ctx, { groupErpId: POPULATION_GROUP }),
        ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it('refuses a caller with the whole-company partner scope but a narrower counterparty scope', async () => {
        f.state.counterpartyScope = { kind: 'department' };
        await expect(
            preview.preview(f.ctx, { groupErpId: POPULATION_GROUP }),
        ).rejects.toBeInstanceOf(ForbiddenError);
    });
});
