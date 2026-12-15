import { describe, expect, it, vi } from 'vitest';

import { ActingProfileService } from '../../acting-profile.service';

vi.mock('shared', () => ({
    ctxQuery: vi.fn(),
    withAggregateLock: async (
        _c: unknown,
        ctx: unknown,
        _k: string,
        work: (c: unknown) => unknown,
    ) => work(ctx),
}));

import { ctxQuery } from 'shared';

const counterparty = { id: 7, fullName: 'Counterparty LLC', shortName: 'CP' } as never;

function setup(existing: boolean) {
    vi.mocked(ctxQuery).mockResolvedValue(existing ? [{ id: '5' }] : []);
    const saved: Array<{ kind: string; entity: Record<string, unknown> }> = [];
    const connection = {
        getRepository: (_ctx: unknown, entity: { name: string }) => ({
            findOneOrFail: async () => ({ id: 5, user: { id: 9 } }),
            save: async (e: Record<string, unknown>) => {
                saved.push({ kind: entity.name, entity: e });
                return e;
            },
        }),
    };
    const channels = { assignToCurrentChannel: vi.fn() };
    const roles = { getCustomerRole: vi.fn().mockResolvedValue({ id: 2 }) };
    const service = new ActingProfileService(
        connection as never,
        channels as never,
        roles as never,
    );
    return { service, saved, channels };
}

describe('ActingProfileService', () => {
    it('reuses the existing technical profile without creating anything', async () => {
        const { service, saved } = setup(true);
        const customer = await service.findOrCreate({} as never, counterparty);
        expect(customer.id).toBe(5);
        expect(saved).toEqual([]);
    });

    it('creates a login-less profile: no authentication method, unreachable address, marked role', async () => {
        const { service, saved, channels } = setup(false);
        await service.findOrCreate({} as never, counterparty);
        const user = saved.find(s => s.kind === 'User')?.entity;
        const customer = saved.find(s => s.kind === 'Customer')?.entity;
        expect(user).toMatchObject({ identifier: 'acting-7@acting.invalid', verified: false });
        expect(user).not.toHaveProperty('authenticationMethods');
        expect(customer).toMatchObject({
            emailAddress: 'acting-7@acting.invalid',
            customFields: { counterpartyId: '7', portalRole: 'acting_profile' },
        });
        expect(channels.assignToCurrentChannel).toHaveBeenCalledTimes(1);
    });
});
