import { testRequestContext } from 'shared';
import { describe, expect, it, vi } from 'vitest';
import { PERMISSIONS_METADATA_KEY, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { IntegrationEventListResolver } from '../../integration-event-list.resolver';
import { InvalidListOptionsError } from '../../list-options';

describe('IntegrationEventListResolver', () => {
    const prototype = IntegrationEventListResolver.prototype;

    it.each([
        'integrationInboxIssues',
        'integrationOutboxProblems',
        'integrationEventFilterSuggestions',
    ])(
        '%s is read-only: ManageErpIntegration or ReadExchangeHealth, not the recovery permission',
        methodName => {
            const permissions = Reflect.getMetadata(
                PERMISSIONS_METADATA_KEY,
                prototype[methodName as keyof typeof prototype],
            );
            expect(permissions).toEqual([
                CustomPermission.ManageErpIntegration.Permission,
                CustomPermission.ReadExchangeHealth.Permission,
            ]);
        },
    );

    it('turns an invalid filter into a UserInputError instead of a 500', async () => {
        const lists = {
            listInboxIssues: vi
                .fn()
                .mockRejectedValue(new InvalidListOptionsError('Cannot filter on "payload"')),
            listOutboxProblems: vi.fn(),
        };
        const resolver = new IntegrationEventListResolver(lists as never);

        await expect(
            resolver.integrationInboxIssues(testRequestContext, { options: {} }),
        ).rejects.toThrow(UserInputError);
    });

    it('lets unexpected errors through untouched', async () => {
        const lists = { listOutboxProblems: vi.fn().mockRejectedValue(new Error('db down')) };
        const resolver = new IntegrationEventListResolver(lists as never);

        await expect(resolver.integrationOutboxProblems(testRequestContext, {})).rejects.toThrow(
            'db down',
        );
    });

    describe('integrationEventFilterSuggestions', () => {
        const resolver = new IntegrationEventListResolver({} as never);

        it('offers the registered inbox streams and outbox event types, best match first', () => {
            expect(
                resolver.integrationEventFilterSuggestions({ list: 'inbox', prefix: 'order' }),
            ).toContain('order-state');
            expect(
                resolver.integrationEventFilterSuggestions({ list: 'outbox', prefix: '' }),
            ).toEqual([
                'contract.changed',
                'counterparty.changed',
                'order.cancel-requested',
                'order.confirmed',
                'rebate-settlement.ready',
                'trading-point.changed',
            ]);
            expect(
                resolver.integrationEventFilterSuggestions({ list: 'inbox', prefix: '', limit: 3 }),
            ).toHaveLength(3);
        });

        it('rejects an unknown list and an over-long prefix', () => {
            expect(() =>
                resolver.integrationEventFilterSuggestions({ list: 'payload', prefix: '' }),
            ).toThrow(UserInputError);
            expect(() =>
                resolver.integrationEventFilterSuggestions({
                    list: 'inbox',
                    prefix: 'x'.repeat(65),
                }),
            ).toThrow(UserInputError);
        });
    });
});
