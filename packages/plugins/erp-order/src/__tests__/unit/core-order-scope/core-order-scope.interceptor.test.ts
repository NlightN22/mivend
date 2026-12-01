import { describe, expect, it, vi, type Mock } from 'vitest';
import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import * as core from '@vendure/core';

import { CORE_ORDER_OPERATIONS } from '../../../core-order-scope/core-order-operations';
import {
    CoreOrderScopeInterceptor,
    SuperAdminOnlyError,
} from '../../../core-order-scope/core-order-scope.interceptor';

vi.mock('@vendure/core', async importOriginal => ({
    ...(await importOriginal<typeof import('@vendure/core')>()),
    internal_getRequestContext: vi.fn(),
}));

function run(
    field: string,
    parent = 'Mutation',
    apiType = 'admin',
    superAdmin = false,
): { result: ReturnType<CoreOrderScopeInterceptor['intercept']>; scope: { assertInScope: Mock } } {
    vi.mocked(core.internal_getRequestContext).mockReturnValue({
        apiType,
        userHasPermissions: () => superAdmin,
    } as never);
    vi.spyOn(GqlExecutionContext, 'create').mockReturnValue({
        getInfo: () => ({ fieldName: field, parentType: { name: parent } }),
        getArgs: () => ({ id: '2' }),
        getContext: () => ({ req: {} }),
    } as never);
    const scope = { assertInScope: vi.fn(async () => undefined) };
    const next = { handle: vi.fn(() => 'resolved') } as unknown as CallHandler;
    const context = { getType: () => 'graphql' } as unknown as ExecutionContext;
    const result = new CoreOrderScopeInterceptor(scope as never).intercept(context, next);
    return { result, scope };
}

describe('CoreOrderScopeInterceptor', () => {
    it('checks a registered Admin API root operation before core runs', async () => {
        const { result, scope } = run('cancelOrder');
        await expect(result).resolves.toBe('resolved');
        expect(scope.assertInScope).toHaveBeenCalledWith(expect.anything(), 'cancelOrder', {
            id: '2',
        });
    });

    it.each([
        ['the Shop API', () => run('cancelOrder', 'Mutation', 'shop')],
        ['a nested field', () => run('order', 'OrderLine')],
        ['an operation outside the registry', () => run('visibleOrders', 'Query')],
        ['a superadmin', () => run('transitionOrderToState', 'Mutation', 'admin', true)],
    ])('does not check %s', async (_label, start) => {
        const { result, scope } = start();
        await expect(result).resolves.toBe('resolved');
        expect(scope.assertInScope).not.toHaveBeenCalled();
    });

    describe('superadmin-only operations', () => {
        const restricted = Object.entries(CORE_ORDER_OPERATIONS)
            .filter(([, op]) => 'superAdminOnly' in op)
            .map(([name]) => name);

        it('registers the payment, money, order-edit and draft write operations', () => {
            expect(restricted).toEqual(
                expect.arrayContaining([
                    'addManualPaymentToOrder',
                    'settlePayment',
                    'cancelPayment',
                    'transitionPaymentToState',
                    'modifyOrder',
                    'setOrderCustomFields',
                    'setOrderCustomer',
                    'addItemToDraftOrder',
                    'setCustomerForDraftOrder',
                    'transitionOrderToState',
                    'addFulfillmentToOrder',
                    'transitionFulfillmentToState',
                ]),
            );
            expect(restricted).not.toContain('cancelOrder');
        });

        it.each(['settlePayment', 'modifyOrder', 'addItemToDraftOrder'])(
            'refuses %s for a staff caller before core runs, naming what to use',
            async field => {
                const { result, scope } = run(field);
                await expect(result).rejects.toThrow(SuperAdminOnlyError);
                await expect(result).rejects.toThrow(/superadmin only; \S+/);
                expect(scope.assertInScope).not.toHaveBeenCalled();
            },
        );

        it('lets the superadmin through', async () => {
            const { result } = run('settlePayment', 'Mutation', 'admin', true);
            await expect(result).resolves.toBe('resolved');
        });

        it('leaves the Shop API alone', async () => {
            const { result } = run('settlePayment', 'Mutation', 'shop');
            await expect(result).resolves.toBe('resolved');
        });
    });
});
