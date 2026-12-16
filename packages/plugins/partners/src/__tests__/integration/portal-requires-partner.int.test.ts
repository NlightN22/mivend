import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import { CounterpartyPortalAccessService, PortalPartnerGate } from '@mivend/plugin-counterparty';
import { dropTestSchema } from 'shared';

import { PortalPartnerSourceService } from '../../portal-partner-source.service';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the check reads the open link joined to a non-retired partner under the link lock.
let f: PartnerFixture;
let access: CounterpartyPortalAccessService;
let gate: PortalPartnerGate;
const restore = vi.fn(async (): Promise<{ id: number } | null> => null);
let createDelayMs = 0;

beforeAll(async () => {
    f = await createPartnerFixture('portal_requires_partner');
    await f.dataSource.query(`CREATE TABLE customer (id serial PRIMARY KEY,
        "customFieldsCounterpartyid" varchar, "customFieldsPortalrole" varchar, "deletedAt" timestamp)`);
    gate = new PortalPartnerGate();
    new PortalPartnerSourceService(f.connection as never, gate, f.scopes, f.read).onModuleInit();
    const customerService = {
        create: async (
            ctx: { em: { query: (sql: string, p: unknown[]) => Promise<unknown[]> } },
            input: {
                customFields: { counterpartyId: number };
            },
        ) => {
            await new Promise(resolve => setTimeout(resolve, createDelayMs));
            const rows = (await ctx.em.query(
                `INSERT INTO customer ("customFieldsCounterpartyid") VALUES ($1) RETURNING id`,
                [String(input.customFields.counterpartyId)],
            )) as Array<{ id: number }>;
            return { id: rows[0].id };
        },
    };
    access = new CounterpartyPortalAccessService(
        f.connection as never,
        customerService as never,
        { assertCounterpartyWritable: async () => undefined } as never,
        {
            chosenContacts: async (_c: unknown, ids: Array<string | number>) =>
                new Map(
                    ids.map(id => [String(id), { email: 'a@example.test', phone: '+10000000000' }]),
                ),
        } as never,
        { restore } as never,
        gate,
    );
});
beforeEach(async () => {
    await f.reset();
    await f.dataSource.query('TRUNCATE customer');
    restore.mockClear();
    restore.mockResolvedValue(null);
    createDelayMs = 0;
});
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

const partnerOf = async (name: string): Promise<number> =>
    Number(
        (
            await f.write.create(f.ctx, {
                counterpartyId: String(await f.counterparty(name)),
                name,
                responsibleAdministratorId: '1',
            })
        ).id,
    );
const customers = (): Promise<unknown[]> => f.dataSource.query('SELECT id FROM customer');
const ctxOf = (): RequestContext => f.ctx;

describe('portal access requires a current partner', () => {
    it('refuses activation for a counterparty without a partner and creates nothing', async () => {
        const c = await f.counterparty('Lonely');

        await expect(access.activate(ctxOf(), c)).rejects.toMatchObject({ code: 'no_partner' });
        expect(await customers()).toHaveLength(0);
    });

    it('allows activation once the counterparty belongs to a partner', async () => {
        const [p, c] = [await partnerOf('A'), await f.counterparty('Member')];
        await f.links.link(f.ctx, p, c);

        await access.activate(ctxOf(), c);
        expect(await customers()).toHaveLength(1);
    });

    it('refuses when the only partner is retired', async () => {
        const [a, b, c] = [await partnerOf('A'), await partnerOf('B'), await f.counterparty('M')];
        await f.links.link(f.ctx, a, c);
        await f.dataSource.query('UPDATE partner SET "retiredIntoPartnerId" = $1 WHERE id = $2', [
            b,
            a,
        ]);

        await expect(access.activate(ctxOf(), c)).rejects.toMatchObject({ code: 'no_partner' });
    });

    it('refuses once the link was closed, keeping the closed period out of the check', async () => {
        const [p, c] = [await partnerOf('A'), await f.counterparty('M')];
        await f.dataSource.query(
            `INSERT INTO partner_counterparty ("partnerId", "counterpartyId", "validFrom", "validTo")
             VALUES ($1, $2, '2020-01-01', '2021-01-01')`,
            [p, c],
        );

        await expect(access.activate(ctxOf(), c)).rejects.toMatchObject({ code: 'no_partner' });
    });

    it('does not restore a revoked login for a counterparty without a partner', async () => {
        const c = await f.counterparty('Lonely');
        restore.mockResolvedValue({ id: 99 });

        await expect(access.activate(ctxOf(), c)).rejects.toMatchObject({ code: 'no_partner' });
        expect(restore).not.toHaveBeenCalled();
    });

    it('restores a revoked login when the counterparty has a partner', async () => {
        const [p, c] = [await partnerOf('A'), await f.counterparty('M')];
        await f.links.link(f.ctx, p, c);
        restore.mockResolvedValue({ id: 99 });

        await access.activate(ctxOf(), c);
        expect(restore).toHaveBeenCalledOnce();
    });

    it('reports a skip code in a batch instead of failing the run', async () => {
        const [p, member, lonely] = [
            await partnerOf('A'),
            await f.counterparty('Member'),
            await f.counterparty('Lonely'),
        ];
        await f.links.link(f.ctx, p, member);

        const results = await access.applyBatch(ctxOf(), [
            { counterpartyId: lonely, action: 'activate' },
            { counterpartyId: member, action: 'activate' },
        ]);
        expect(results.map(r => r.success)).toEqual([false, true]);
        expect(results[0].error).toMatch(/no current partner/);
    });

    it('answers a review without taking the link lock', async () => {
        const [p, c] = [await partnerOf('A'), await f.counterparty('M')];
        expect(await gate.hasPartner(ctxOf(), c)).toBe(false);
        await f.links.link(f.ctx, p, c);
        expect(await gate.hasPartner(ctxOf(), c)).toBe(true);
    });
});

describe('activation racing an unlink of the counterparty', () => {
    it('keeps the link open until a started activation commits, then lets the unlink run', async () => {
        const [p, c] = [await partnerOf('A'), await f.counterparty('M')];
        await f.links.link(f.ctx, p, c);
        createDelayMs = 200;
        const finished: string[] = [];

        const activation = access.activate(ctxOf(), c).then(() => finished.push('activate'));
        await new Promise(resolve => setTimeout(resolve, 60));
        const unlink = f.links.unlink(f.ctx, p, c).then(() => finished.push('unlink'));
        await Promise.all([activation, unlink]);

        expect(finished).toEqual(['activate', 'unlink']);
        expect(await customers()).toHaveLength(1);
    });

    it('never leaves a login created by an activation that saw no partner', async () => {
        for (let round = 0; round < 5; round += 1) {
            await f.reset();
            await f.dataSource.query('TRUNCATE customer');
            const [p, c] = [await partnerOf('A'), await f.counterparty('M')];
            await f.links.link(f.ctx, p, c);

            const [activation] = await Promise.allSettled([
                access.activate(ctxOf(), c),
                f.links.unlink(f.ctx, p, c),
            ]);
            const created = (await customers()).length;
            expect(activation.status === 'fulfilled' ? 1 : 0).toBe(created);
            if (activation.status === 'rejected') {
                expect(activation.reason).toMatchObject({ code: 'no_partner' });
            }
        }
    });
});
