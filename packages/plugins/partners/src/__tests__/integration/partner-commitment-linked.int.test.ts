import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { dropTestSchema } from 'shared';

import { PartnerCommitmentReadService } from '../../commitment/partner-commitment-read.service';
import { createCommitmentKit, type CommitmentKit } from './partner-commitment-kit';
import { createPartnerFixture, type PartnerFixture } from './partner-fixture';

// Real Postgres: a commitment is a partner-wide figure, so the linked scope gets none of it.
let f: PartnerFixture;
let kit: CommitmentKit;
let reads: PartnerCommitmentReadService;

beforeAll(async () => {
    f = await createPartnerFixture('partner_commitment_linked');
    kit = await createCommitmentKit(f);
    reads = new PartnerCommitmentReadService(
        f.connection,
        kit.access,
        {} as never,
        {} as never,
        {} as never,
        kit.warnings,
    );
});
beforeEach(() => f.reset());
afterAll(async () => {
    await f.dataSource.destroy();
    await dropTestSchema(f.schema);
});

describe('partner commitments under the linked partner scope', () => {
    it('gives no commitment, target or tree, although the partner itself is visible', async () => {
        const seen = await f.counterparty('seen trading');
        const unseen = await f.counterparty('unseen trading');
        const created = await f.write.create(f.ctx, {
            counterpartyId: String(seen),
            name: 'partner-a',
            responsibleAdministratorId: '1',
        });
        const partnerId = Number(created.id);
        await f.links.link(f.ctx, partnerId, unseen);
        const input = {
            partnerId: String(partnerId),
            kind: 'amount' as const,
            currency: 'RUB',
            scope: 'contract' as const,
            target: '100.00',
            mode: 'target' as const,
            validFrom: '2027-01-01',
            validTo: '2027-12-31',
        };
        const commitment = await kit.service.create(f.ctx, input);
        expect(await reads.list(f.ctx, partnerId)).toHaveLength(1);

        f.state.hiddenCounterparties = [unseen];
        f.state.scope = { kind: 'linked', administratorId: 2 } as never;

        expect(await f.read.get(f.ctx, partnerId)).toMatchObject({ limitedView: true });
        expect(await reads.list(f.ctx, partnerId)).toEqual([]);
        expect(await reads.effective(f.ctx, partnerId)).toEqual([]);
        expect(await reads.get(f.ctx, Number(commitment.id))).toBeNull();
        await expect(kit.service.create(f.ctx, input)).rejects.toThrow();
    });
});
