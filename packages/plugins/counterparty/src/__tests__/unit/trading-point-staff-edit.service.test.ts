import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    CustomerService,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import type { AccessScopeService } from '@mivend/plugin-access-control';
import type { VersioningService } from '@mivend/plugin-versioning';
import { TradingPointService } from '../../trading-point.service';
import { TradingPoint } from '../../entities/trading-point.entity';
import { ContactPerson } from '../../entities/contact-person.entity';
import { Counterparty } from '../../entities/counterparty.entity';

const mockTpRepo = {
    query: vi.fn().mockResolvedValue([]),
    findOne: vi.fn(),
    save: vi.fn(async (record: unknown) => record),
};

const mockCpRepo = {
    create: vi.fn((input: unknown) => input),
    delete: vi.fn(),
};

const mockCounterpartyRepo = {
    findOne: vi.fn(),
};

const mockConnection = {
    getRepository: vi.fn((ctx: unknown, entity: unknown) => {
        if (entity === TradingPoint) return mockTpRepo;
        if (entity === ContactPerson) return mockCpRepo;
        if (entity === Counterparty) return mockCounterpartyRepo;
        return mockTpRepo;
    }),
};

const mockCustomerService = {} as unknown as CustomerService;
const mockAccessScopeService = {
    assertCounterpartyWritable: vi.fn(),
} as unknown as AccessScopeService;
const mockVersioningService = {
    recordChange: vi.fn(),
} as unknown as VersioningService;
const mockCtx = {} as unknown as RequestContext;

describe('TradingPointService — staff-initiated edits (updateDetails/setActive)', () => {
    let service: TradingPointService;

    beforeEach(() => {
        vi.clearAllMocks();
        mockCounterpartyRepo.findOne.mockResolvedValue({ id: 'cp-1' });
        service = new TradingPointService(
            mockConnection as unknown as TransactionalConnection,
            mockCustomerService,
            mockAccessScopeService,
            mockVersioningService,
            {} as never,
            { bump: async () => 1 } as never,
        );
    });

    describe('updateDetails location', () => {
        const base = {
            id: 'tp-1',
            name: 'Point A',
            address: 'Addr',
            workingHours: null,
            deliveryComment: null,
            counterpartyId: 'cp-1',
            contacts: [],
        };

        it('refuses to clear the location', async () => {
            mockTpRepo.findOne.mockResolvedValue({ ...base, latitude: 10, longitude: 20 });
            await expect(
                service.updateDetails(mockCtx, 'tp-1', { latitude: null, longitude: null }),
            ).rejects.toThrow(UserInputError);
            expect(mockTpRepo.save).not.toHaveBeenCalled();
        });

        it('refuses an edit of a point without location unless it supplies one', async () => {
            mockTpRepo.findOne.mockResolvedValue({ ...base, latitude: null, longitude: null });
            await expect(
                service.updateDetails(mockCtx, 'tp-1', { address: 'New' }),
            ).rejects.toThrow(UserInputError);
        });

        it('rejects an out-of-range location', async () => {
            mockTpRepo.findOne.mockResolvedValue({ ...base, latitude: 10, longitude: 20 });
            await expect(
                service.updateDetails(mockCtx, 'tp-1', { latitude: 91, longitude: 20 }),
            ).rejects.toThrow(UserInputError);
        });

        it('saves and versions a supplied location for a legacy point', async () => {
            mockTpRepo.findOne.mockResolvedValue({ ...base, latitude: null, longitude: null });
            mockTpRepo.save.mockImplementation(async (r: unknown) => r);
            await service.updateDetails(mockCtx, 'tp-1', { latitude: 1.5, longitude: 2.5 });
            expect(mockVersioningService.recordChange).toHaveBeenCalledWith(
                mockCtx,
                expect.objectContaining({
                    changedFields: {
                        location: {
                            from: { latitude: null, longitude: null },
                            to: { latitude: 1.5, longitude: 2.5 },
                        },
                    },
                }),
            );
        });
    });

    describe('updateDetails', () => {
        it('records the real from/to contact values, not just counts', async () => {
            mockTpRepo.findOne.mockResolvedValue({
                id: 'tp-1',
                name: 'Point A',
                address: 'Old Address',
                workingHours: null,
                deliveryComment: null,
                counterpartyId: 'cp-1',
                latitude: 10,
                longitude: 20,
                contacts: [{ name: 'Ivan', phone: '123', email: null, isPrimary: true }],
            });

            await service.updateDetails(mockCtx, 'tp-1', {
                contacts: [
                    {
                        name: 'Petr Petrov',
                        phone: '+7 913 123 45 67',
                        email: null,
                        isPrimary: true,
                    },
                ],
            });

            expect(mockCpRepo.delete).toHaveBeenCalledWith({ tradingPoint: { id: 'tp-1' } });
            expect(mockVersioningService.recordChange).toHaveBeenCalledWith(
                mockCtx,
                expect.objectContaining({
                    entityName: 'TradingPoint',
                    entityId: 'tp-1',
                    action: 'update',
                    changedFields: {
                        contacts: {
                            from: [{ name: 'Ivan', phone: '123', email: null, isPrimary: true }],
                            to: [
                                {
                                    name: 'Petr Petrov',
                                    phone: '+7 913 123 45 67',
                                    email: null,
                                    isPrimary: true,
                                },
                            ],
                        },
                    },
                }),
            );
        });

        it('does not touch contacts or record a version entry when submitted contacts are unchanged', async () => {
            mockTpRepo.findOne.mockResolvedValue({
                id: 'tp-1',
                name: 'Point A',
                address: 'Same Address',
                workingHours: null,
                deliveryComment: null,
                counterpartyId: 'cp-1',
                latitude: 10,
                longitude: 20,
                contacts: [{ name: 'Ivan', phone: '123', email: null, isPrimary: true }],
            });

            await service.updateDetails(mockCtx, 'tp-1', {
                // Same values the edit form always re-submits even when the caller only meant
                // to change the address — this must be a no-op for contacts specifically.
                contacts: [{ name: 'Ivan', phone: '123', email: null, isPrimary: true }],
            });

            expect(mockCpRepo.delete).not.toHaveBeenCalled();
            expect(mockVersioningService.recordChange).not.toHaveBeenCalled();
        });

        it('treats the same contacts in a different order as unchanged', async () => {
            const ivan = { name: 'Ivan', phone: '123', email: null, isPrimary: true };
            const petr = { name: 'Petr', phone: null, email: null, isPrimary: false };
            mockTpRepo.findOne.mockResolvedValue({
                id: 'tp-1',
                name: 'Point A',
                address: 'Same Address',
                workingHours: null,
                deliveryComment: null,
                counterpartyId: 'cp-1',
                latitude: 10,
                longitude: 20,
                contacts: [petr, ivan],
            });

            await service.updateDetails(mockCtx, 'tp-1', { contacts: [ivan, petr] });

            expect(mockCpRepo.delete).not.toHaveBeenCalled();
            expect(mockVersioningService.recordChange).not.toHaveBeenCalled();
        });

        it('records a field-level diff for a plain attribute change', async () => {
            mockTpRepo.findOne.mockResolvedValue({
                id: 'tp-1',
                name: 'Point A',
                address: 'Old Address',
                workingHours: null,
                deliveryComment: null,
                counterpartyId: 'cp-1',
                latitude: 10,
                longitude: 20,
                contacts: [],
            });

            await service.updateDetails(mockCtx, 'tp-1', { address: 'New Address 5' });

            expect(mockVersioningService.recordChange).toHaveBeenCalledWith(
                mockCtx,
                expect.objectContaining({
                    changedFields: { address: { from: 'Old Address', to: 'New Address 5' } },
                }),
            );
        });
    });

    describe('setActive', () => {
        it('records a reactivate action with no field diff', async () => {
            mockTpRepo.findOne.mockResolvedValue({
                id: 'tp-1',
                isActive: false,
                customerStatus: 'hidden',
                counterpartyId: 'cp-1',
                address: 'Test Street 1',
                latitude: 10,
                longitude: 20,
            });

            await service.setActive(mockCtx, 'tp-1', true);

            expect(mockVersioningService.recordChange).toHaveBeenCalledWith(
                mockCtx,
                expect.objectContaining({
                    entityName: 'TradingPoint',
                    entityId: 'tp-1',
                    action: 'reactivate',
                }),
            );
        });
    });

    describe('updateDetails field validation', () => {
        const point = {
            id: 'tp-1',
            name: 'Point A',
            address: 'Old Address',
            workingHours: null,
            deliveryComment: null,
            counterpartyId: 'cp-1',
            latitude: 10,
            longitude: 20,
            contacts: [],
        };

        it.each([
            ['an address without a house number', { address: 'Some long street' }],
            ['a one-word contact name', { contacts: [{ name: 'Ivan' }] }],
            [
                'an incomplete contact phone',
                { contacts: [{ name: 'Ivan Petrov', phone: '+7 913' }] },
            ],
            ['a malformed contact e-mail', { contacts: [{ name: 'Ivan Petrov', email: 'a@b' }] }],
            ['over-long working hours', { workingHours: '9'.repeat(201) }],
        ])('rejects %s and saves nothing', async (_label, patch) => {
            mockTpRepo.findOne.mockResolvedValue({ ...point });
            await expect(service.updateDetails(mockCtx, 'tp-1', patch)).rejects.toThrow(
                UserInputError,
            );
            expect(mockTpRepo.save).not.toHaveBeenCalled();
        });

        it('leaves an untouched ERP address with no house number alone', async () => {
            mockTpRepo.findOne.mockResolvedValue({ ...point, address: 'Legacy' });
            await service.updateDetails(mockCtx, 'tp-1', { address: 'Legacy', name: 'Point B' });
            expect(mockTpRepo.save).toHaveBeenCalled();
        });
    });
});
