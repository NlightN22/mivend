import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { TerritoryEscalation } from '../../entities/territory-escalation.entity';
import type { EscalationRecipients } from '../../escalation-rules';
import { TerritoryEscalationService } from '../../territory-escalation.service';
import { createFixture, type Fixture } from './fixture';

// Real Postgres: the candidate query, the ledger insert-or-ignore and the lock decide that each notice goes out once.
let f: Fixture;
let service: TerritoryEscalationService;
let sent: Array<{ recipientId: string; sourceType: string; message: string }>;
let failNotify = false;
let recipients: EscalationRecipients;
const settings = { graceDays: 7, escalationDays: 5 };

const ageCounterparty = (id: number, days: number): Promise<unknown> =>
    f.dataSource.query(
        `UPDATE "counterparty" SET "createdAt" = now() - interval '${days} days' WHERE id = ${id}`,
    );
const ledger = (): Promise<TerritoryEscalation[]> =>
    f.dataSource.getRepository(TerritoryEscalation).find({ order: { id: 'ASC' } });

beforeAll(async () => {
    f = await createFixture('territories_escalation');
    service = new TerritoryEscalationService(
        f.connection,
        { get: async () => settings } as never,
        { resolve: async () => recipients } as never,
        {
            create: async (_ctx: unknown, input: (typeof sent)[number]) => {
                if (failNotify) throw new Error('notification store is down');
                sent.push(input);
            },
        } as never,
    );
});

beforeEach(async () => {
    await f.reset();
    sent = [];
    failNotify = false;
    recipients = { heads: new Map([['dept-1', ['10']]]), directors: ['90'] };
    await f.channel('b2b');
});

afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('territory escalation', () => {
    it('tells the department head once after the grace period and not before', async () => {
        const young = Number((await f.counterparty(true, 'dept-1')).id);
        const old = Number((await f.counterparty(true, 'dept-1')).id);
        await ageCounterparty(young, 3);
        await ageCounterparty(old, 8);
        await service.run(f.ctx);
        await service.run(f.ctx);
        expect(sent.map(n => n.recipientId)).toEqual(['10']);
        expect((await ledger()).map(r => [r.counterpartyId, r.level])).toEqual([[old, 1]]);
    });

    it('escalates to the general director a further period later, once', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        await ageCounterparty(cp, 8);
        await service.run(f.ctx);
        await ageCounterparty(cp, 13);
        await service.run(f.ctx);
        await service.run(f.ctx);
        expect(sent.map(n => n.recipientId)).toEqual(['10', '90']);
        expect((await ledger()).map(r => r.level)).toEqual([1, 2]);
    });

    it('does not notify a counterparty that has a territory and ignores inactive ones', async () => {
        const covered = Number((await f.counterparty(true, 'dept-1')).id);
        const inactive = Number((await f.counterparty(false, 'dept-1')).id);
        const territory = Number((await f.territory('a', 'dept-1', 'b2b')).id);
        await ageCounterparty(covered, 30);
        await ageCounterparty(inactive, 30);
        await f.members.add(f.ctx, territory, [covered], '2026-01-01');
        await service.run(f.ctx);
        expect(sent).toEqual([]);
    });

    it('leaves a counterparty unrecorded when nobody can be told, and records it once a head exists', async () => {
        const cp = Number((await f.counterparty(true, 'dept-9')).id);
        await ageCounterparty(cp, 8);
        await service.run(f.ctx);
        expect(await ledger()).toEqual([]);
        recipients = { heads: new Map([['dept-9', ['19']]]), directors: ['90'] };
        await service.run(f.ctx);
        expect(sent.map(n => n.recipientId)).toEqual(['19']);
    });

    it('rolls the ledger back when the notification fails, so the next pass sends it', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        await ageCounterparty(cp, 8);
        failNotify = true;
        await expect(service.run(f.ctx)).rejects.toThrow(/store is down/);
        expect(await ledger()).toEqual([]);
        failNotify = false;
        await service.run(f.ctx);
        expect(sent).toHaveLength(1);
    });

    it('sends one notice per counterparty and level when two passes run at once', async () => {
        for (let i = 0; i < 3; i += 1) {
            await ageCounterparty(Number((await f.counterparty(true, 'dept-1')).id), 8);
        }
        await Promise.all([service.run(f.ctx), service.run(f.ctx)]);
        expect(await ledger()).toHaveLength(3);
        expect(sent).toHaveLength(1);
        expect(sent[0].message).toContain('3 counterparties');
    });

    it('starts a new episode, and a new notice, when a counterparty loses its territory again', async () => {
        const cp = Number((await f.counterparty(true, 'dept-1')).id);
        const territory = Number((await f.territory('a', 'dept-1', 'b2b')).id);
        await ageCounterparty(cp, 40);
        await f.members.add(f.ctx, territory, [cp], '2026-01-01');
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = false');
        const day = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
        await f.members.close(f.ctx, territory, [cp], day);
        await f.dataSource.query('UPDATE "counterparty" SET "isActive" = true');
        await service.run(f.ctx);
        expect(sent).toHaveLength(1);
    });
});
