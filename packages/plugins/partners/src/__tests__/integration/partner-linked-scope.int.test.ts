import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: the linked scope withholds partner-wide figures and never writes.
let f: PartnerFixture;

beforeAll(async () => {
    f = await createPartnerFixture('partners_linked');
});
beforeEach(() => f.reset());
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('linked partner scope', () => {
    it('masks the partner credit figures and the hidden counterparty count', async () => {
        const seen = await f.counterparty('seen trading');
        const unseen = await f.counterparty('unseen trading');
        const { id } = await f.write.create(f.ctx, {
            counterpartyId: String(seen),
            name: 'partner-a',
            responsibleAdministratorId: '1',
        });
        await f.links.link(f.ctx, Number(id), unseen);
        await f.dataSource.query(
            `UPDATE "partner" SET "creditLimitAmount" = 5000, "creditTermDays" = 30 WHERE "id" = $1`,
            [id],
        );
        f.state.hiddenCounterparties = [unseen];
        f.state.scope = { kind: 'linked', administratorId: 2 } as never;

        expect(await f.read.get(f.ctx, Number(id))).toMatchObject({
            limitedView: true,
            counterpartyCount: 1,
            creditLimitAmount: null,
            creditTermDays: null,
            responsibleAdministratorId: null,
            responsibleName: null,
        });
        expect((await f.scopes.resolve(f.ctx, true)).linked).toBe(false);
        await expect(f.scopes.assertCanWrite(f.ctx, { id })).rejects.toThrow();

        f.state.hiddenCounterparties = [seen, unseen];
        expect(await f.read.get(f.ctx, Number(id))).toBeNull();
    });
});
