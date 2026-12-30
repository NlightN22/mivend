import { describe, expect, it, Mock, vi } from 'vitest';

import { ActingEligibilityService } from '../../acting-eligibility.service';

const activeCounterparty = { id: 'cp-1', isActive: true };
const point = { id: 'tp-1', counterpartyId: 'cp-1', isActive: true, customerStatus: 'active' };
const technical = { id: 'cu-tech', user: { id: 'u-tech' } };
interface SetupResult {
    service: ActingEligibilityService;
    accessScope: { assertWritableOrOfOwnedPartner: Mock<() => Promise<void>> };
    profiles: { findOrCreate: Mock };
}

function setup(overrides: {
    counterparty?: unknown;
    linkedId?: string | null;
    customer?: unknown;
    point?: unknown;
    site?: unknown;
    scopeError?: Error;
    profile?: unknown;
}): SetupResult {
    const counterparty = 'counterparty' in overrides ? overrides.counterparty : activeCounterparty;
    const connection = { getRepository: () => ({ findOne: async () => counterparty }) };
    const customers = {
        findOne: vi
            .fn()
            .mockResolvedValue(
                'customer' in overrides ? overrides.customer : { id: 'cu-1', user: { id: 'u-1' } },
            ),
    };
    const accessScope = {
        assertWritableOrOfOwnedPartner: vi.fn(async () => {
            if (overrides.scopeError) throw overrides.scopeError;
        }),
    };
    const counterparties = {
        ...accessScope,
        getLinkedCustomerId: async () => ('linkedId' in overrides ? overrides.linkedId : 'cu-1'),
    };
    const sites = {
        find: async () => ('site' in overrides ? overrides.site : { point, own: true }),
    };
    const profiles = {
        findOrCreate: vi
            .fn()
            .mockResolvedValue('profile' in overrides ? overrides.profile : technical),
    };
    const service = new ActingEligibilityService(
        connection as never,
        customers as never,
        counterparties as never,
        sites as never,
        profiles as never,
    );
    return { service, accessScope, profiles };
}

const ctx = {} as never;

describe('ActingEligibilityService', () => {
    it('resolves the linked customer user of an active counterparty and a valid point', async () => {
        const { service } = setup({});
        expect(await service.resolveForManager(ctx, 'cp-1', 'tp-1')).toEqual({
            counterpartyId: 'cp-1',
            customerId: 'cu-1',
            userId: 'u-1',
            tradingPointId: 'tp-1',
        });
    });

    it('refuses a counterparty outside the manager scope', async () => {
        const { service } = setup({ scopeError: new Error('scope') });
        await expect(service.resolveForManager(ctx, 'cp-1', null)).rejects.toThrow(
            /not allowed|FORBIDDEN|permission/i,
        );
    });

    it('refuses an ERP-inactive counterparty', async () => {
        const { service } = setup({ counterparty: { id: 'cp-1', isActive: false } });
        await expect(service.resolveForManager(ctx, 'cp-1', null)).rejects.toMatchObject({
            extensions: { code: 'ACTING_COUNTERPARTY_INACTIVE' },
        });
    });

    it('uses the technical profile when the counterparty has no portal customer or its customer has no user', async () => {
        for (const o of [{ linkedId: null }, { customer: { id: 'cu-1', user: null } }]) {
            const { service, profiles } = setup(o);
            expect(await service.resolveForManager(ctx, 'cp-1', null)).toEqual({
                counterpartyId: 'cp-1',
                customerId: 'cu-tech',
                userId: 'u-tech',
                tradingPointId: null,
            });
            expect(profiles.findOrCreate).toHaveBeenCalledTimes(1);
        }
    });

    it('never creates a technical profile for a counterparty with a login', async () => {
        const { service, profiles } = setup({});
        await service.resolveForManager(ctx, 'cp-1', null);
        expect(profiles.findOrCreate).not.toHaveBeenCalled();
    });

    it('does not create a profile for an inactive counterparty or outside the scope', async () => {
        const inactive = setup({ counterparty: { id: 'cp-1', isActive: false }, linkedId: null });
        await expect(inactive.service.resolveForManager(ctx, 'cp-1', null)).rejects.toThrow();
        const scoped = setup({ scopeError: new Error('scope'), linkedId: null });
        await expect(scoped.service.resolveForManager(ctx, 'cp-1', null)).rejects.toThrow();
        expect(inactive.profiles.findOrCreate).not.toHaveBeenCalled();
        expect(scoped.profiles.findOrCreate).not.toHaveBeenCalled();
    });

    it('refuses an unknown counterparty', async () => {
        await expect(
            setup({ counterparty: null }).service.resolveForManager(ctx, 'cp-9', null),
        ).rejects.toThrow(/not found/);
    });

    it('refuses a point that is not a site of the counterparty partner', async () => {
        await expect(
            setup({ site: null }).service.resolveForManager(ctx, 'cp-1', 'tp-1'),
        ).rejects.toThrow(/trading point/);
    });

    it('accepts a site of another counterparty of the same partner', async () => {
        const site = { point: { ...point, counterpartyId: 'cp-2' }, own: false };
        const { service } = setup({ site });
        expect((await service.resolveForManager(ctx, 'cp-1', 'tp-1')).tradingPointId).toBe('tp-1');
    });

    it('skips the manager scope check on the exchange side, which has no manager context', async () => {
        const { service, accessScope } = setup({});
        await service.resolveByIds(ctx, 'cp-1', null);
        expect(accessScope.assertWritableOrOfOwnedPartner).not.toHaveBeenCalled();
    });
});
