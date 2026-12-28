import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { dropTestSchema } from 'shared';

import {
    TRUNCATE,
    ctx,
    grantInput,
    seedCounterparties,
    startHarness,
} from './grant-approval-harness';
import type { GrantHarness } from './grant-approval-harness';

// Real Postgres: the caps of special terms by commitment level, on filing and on the draft, and the level stored and sent (#537).

let h: GrantHarness;
let ids: string[];
const manager = Object.assign(Object.create(ctx), { userHasPermissions: () => true }) as typeof ctx;
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number): string => new Date(Date.now() + days * DAY).toISOString();

beforeAll(async () => {
    h = await startHarness('grant_commitment_level');
});
afterAll(async () => {
    await h.dataSource.destroy();
    await dropTestSchema(h.schema);
});
beforeEach(async () => {
    await h.dataSource.query(TRUNCATE);
    await h.limits.set(ctx, 'percent-cap.none', 5);
    ids = await seedCounterparties(h.dataSource);
    h.capPolicy.consequence = 'block';
});

const file = (over: object): Promise<unknown> =>
    h.work.file(ctx, grantInput(ids, over) as never, ids);
const requests = async (): Promise<number> =>
    Number((await h.dataSource.query(`SELECT count(*) AS n FROM discount_grant_request`))[0].n);

describe('hard caps on special terms', () => {
    it.each([
        ['none', 5, 6],
        ['own', 7, 8],
    ])('level %s: %s% is filed, %s% is refused and nothing is stored', async (level, ok, above) => {
        await file({ commitmentLevel: level, percent: ok });
        expect(await requests()).toBe(1);
        await expect(file({ commitmentLevel: level, percent: above })).rejects.toThrow(
            `specialTerms.PERCENT_ABOVE_CAP:${ok}`,
        );
        expect(await requests()).toBe(1);
        const [entry] = await h.dataSource.query(
            `SELECT "commitmentLevel" FROM discount_registry_entry ORDER BY id LIMIT 1`,
        );
        expect(entry.commitmentLevel).toBe(level);
    });

    it('refuses a level that is missing, and a period over the maximum for every level', async () => {
        await expect(file({ commitmentLevel: undefined })).rejects.toThrow(
            'specialTerms.COMMITMENT_LEVEL_REQUIRED',
        );
        await expect(file({ commitmentLevel: 'own', validTo: inDays(120) })).rejects.toThrow(
            'specialTerms.TERM_ABOVE_MAXIMUM:3',
        );
        expect(await requests()).toBe(0);
    });

    it('reads the numbers from the rows: a changed row changes the verdict with no code change', async () => {
        await expect(file({ commitmentLevel: 'none', percent: 9 })).rejects.toThrow(
            'PERCENT_ABOVE_CAP',
        );
        await h.limits.set(ctx, 'percent-cap.none', 10);
        await file({ commitmentLevel: 'none', percent: 9 });
        expect(await requests()).toBe(1);
    });

    it('lets the policy soften the refusal', async () => {
        h.capPolicy.consequence = 'warn';
        await file({ commitmentLevel: 'none', percent: 30 });
        expect(await requests()).toBe(1);
    });

    it('does not cap a promotion for all customers', async () => {
        await h.work.fileRequest(
            ctx,
            grantInput([], {
                commitmentLevel: undefined,
                percent: 30,
                validTo: inDays(200),
            }) as never,
            [],
            true,
        );
        expect(await requests()).toBe(1);
    });
});

describe('the draft', () => {
    const save = (over: object): Promise<unknown> =>
        h.drafts.save(manager, grantInput(ids, over) as never);

    it('cannot be saved above the cap of its level or for a term over the maximum', async () => {
        await expect(save({ commitmentLevel: 'none', percent: 6 })).rejects.toThrow(
            'specialTerms.PERCENT_ABOVE_CAP:5',
        );
        await expect(save({ commitmentLevel: 'own', validTo: inDays(150) })).rejects.toThrow(
            'specialTerms.TERM_ABOVE_MAXIMUM:3',
        );
    });

    it('is saved incomplete, keeps the level and is checked in full on submit', async () => {
        const saved = (await save({ commitmentLevel: undefined, percent: 20 })) as { id: string };
        await expect(
            h.drafts.submit(manager, saved.id as never, async () => undefined),
        ).rejects.toThrow('specialTerms.COMMITMENT_LEVEL_REQUIRED');
        await h.drafts.save(
            manager,
            grantInput(ids, { commitmentLevel: 'none', percent: 4 }) as never,
            saved.id as never,
        );
        const [entry] = await h.dataSource.query(
            `SELECT "commitmentLevel" FROM discount_registry_entry WHERE id = $1`,
            [saved.id],
        );
        expect(entry.commitmentLevel).toBe('none');
    });
});
