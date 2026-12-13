import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerPopulationApplyService } from '../../partner-population-apply.service';
import { PartnerPopulationPreviewService } from '../../partner-population-preview.service';
import { PartnerPopulationReaderService } from '../../partner-population-reader.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the population takes only the chosen group subtree and only valid tax ids.
let f: PartnerFixture;
let preview: PartnerPopulationPreviewService;
let apply: PartnerPopulationApplyService;

beforeAll(async () => {
    f = await createPartnerFixture('partners_population_group');
    const reader = new PartnerPopulationReaderService(f.connection);
    preview = new PartnerPopulationPreviewService(reader, f.scopes);
    apply = new PartnerPopulationApplyService(
        f.connection,
        f.numbering,
        reader,
        f.scopes,
        f.owners,
        f.links,
        f.log,
    );
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource
        .query(`INSERT INTO counterparty_group_erp ("erpId", "name", "parentId") VALUES
        ('top', 'top', NULL), ('mid', 'mid', 'top'), ('leaf', 'leaf', 'mid'), ('sibling', 'sibling', NULL)`);
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const inGroup = async (group: string, inn?: string | null): Promise<number> => {
    const id = await f.counterparty(`Org ${group}`);
    await f.dataSource.query(
        `UPDATE counterparty SET "erpGroupLabel" = $2, inn = COALESCE($3, inn) WHERE id = $1`,
        [id, group, inn ?? null],
    );
    if (inn === null)
        await f.dataSource.query('UPDATE counterparty SET inn = NULL WHERE id = $1', [id]);
    return id;
};
const linked = async (): Promise<number[]> =>
    (
        await f.dataSource.query(
            'SELECT "counterpartyId" FROM partner_counterparty WHERE "validTo" IS NULL ORDER BY 1',
        )
    ).map((r: { counterpartyId: number }) => r.counterpartyId);

describe('partner population by group', () => {
    it('takes the group, its descendants and nothing from a sibling group', async () => {
        const top = await inGroup('top');
        const mid = await inGroup('mid');
        const leaf = await inGroup('leaf');
        await inGroup('sibling');
        const result = await preview.preview(f.ctx, { groupErpId: 'top' });
        expect(result).toMatchObject({ counterparties: 3, partnersToCreate: 3 });
        const midOnly = await preview.preview(f.ctx, { groupErpId: 'mid' });
        expect(midOnly.counterparties).toBe(2);
        await apply.apply(f.ctx, { groupErpId: 'top', maxComponents: 10, confirmPartners: 3 });
        expect(await linked()).toEqual([top, mid, leaf]);
    });

    it('skips and counts counterparties without a valid tax id, and never creates them', async () => {
        const good = await inGroup('top', '7700001111');
        await inGroup('mid', null);
        await inGroup('leaf', '1111111111');
        await inGroup('leaf', '12345');
        const result = await preview.preview(f.ctx, { groupErpId: 'top' });
        expect(result).toMatchObject({
            counterparties: 1,
            withoutValidTaxId: 3,
            partnersToCreate: 1,
        });
        expect(result.withoutValidTaxIdSamples).toHaveLength(3);
        const written = await apply.apply(f.ctx, {
            groupErpId: 'top',
            maxComponents: 10,
            confirmPartners: 1,
        });
        expect(written).toMatchObject({ written: 1, withoutValidTaxId: 3 });
        expect(await linked()).toEqual([good]);
    });

    it('preview counts match apply, and linked ones stay excluded', async () => {
        const a = await inGroup('top');
        await inGroup('leaf');
        await f.write.create(f.ctx, { counterpartyId: String(a), name: 'Linked' });
        const result = await preview.preview(f.ctx, { groupErpId: 'top' });
        expect(result).toMatchObject({ counterparties: 1, alreadyLinked: 1, partnersToCreate: 1 });
        const done = await apply.apply(f.ctx, {
            groupErpId: 'top',
            maxComponents: 10,
            confirmPartners: result.partnersToCreate,
        });
        expect(done.written).toBe(result.partnersToCreate);
    });

    it('refuses an unknown or deleted group instead of reading an empty set', async () => {
        await inGroup('top');
        await f.dataSource.query(
            `UPDATE counterparty_group_erp SET "isDeleted" = true WHERE "erpId" = 'sibling'`,
        );
        for (const groupErpId of ['nope', 'sibling']) {
            await expect(preview.preview(f.ctx, { groupErpId })).rejects.toThrow(
                /group does not exist/,
            );
            await expect(
                apply.apply(f.ctx, { groupErpId, maxComponents: 10, confirmPartners: 0 }),
            ).rejects.toThrow(/group does not exist/);
        }
    });
});
