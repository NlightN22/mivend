import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { CheckPolicyService, CheckRegistry, ChecksService } from '@mivend/plugin-checks';

import { OrderChecksService } from '../../order-checks.service';
import { OrderConfirmabilityService } from '../../order-confirmability.service';
import { ReservationAccessService } from '../../reservation-access.service';
import { ReservationService } from '../../reservation.service';
import {
    TestOrder,
    useReserveOrderHarness,
    type ReserveOrderHarness,
} from './reserve-order.harness';

abstract class Row {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'uuid', default: () => 'gen_random_uuid()' }) uuid!: string;
    @CreateDateColumn() createdAt!: Date;
}

@Entity('confirm_test_check_policy')
@Index(['checkCode', 'stage'], { unique: true, where: '"branchId" IS NULL' })
export class PolicyM extends Row {
    @Column({ type: 'varchar' }) checkCode!: string;
    @Column({ type: 'varchar' }) stage!: string;
    @Column({ type: 'varchar', nullable: true }) branchId!: string | null;
    @Column({ type: 'varchar' }) consequence!: string;
    @Column({ type: 'varchar', nullable: true }) recipient!: string | null;
    @Column({ type: 'boolean', default: true }) enabled!: boolean;
}

@Entity('confirm_test_check_result')
export class ResultM extends Row {
    @Column({ type: 'varchar' }) subjectType!: string;
    @Column({ type: 'varchar' }) subjectId!: string;
    @Column({ type: 'varchar' }) checkCode!: string;
    @Column({ type: 'varchar', nullable: true }) stage!: string | null;
    @Column({ type: 'varchar', nullable: true }) lineRef!: string | null;
    @Column({ type: 'varchar' }) severity!: string;
    @Column({ type: 'varchar' }) messageKey!: string;
    @Column({ type: 'jsonb' }) facts!: unknown;
    @Column({ type: 'varchar', nullable: true }) dataVersion!: string | null;
    @Column({ type: 'timestamp' }) computedAt!: Date;
    @Column({ type: 'boolean', default: false }) stale!: boolean;
}

@Entity('confirm_test_term_request')
export class TermRequestM {
    @PrimaryGeneratedColumn() id!: number;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar' }) status!: string;
}

// Switches for the stubbed collaborators of other plugins and the test providers.
export interface ConfirmWorld {
    failing: Set<'hold' | 'send-only' | 'checkout-hold' | 'throw'>;
    counterparty: boolean;
    contract: boolean;
    multiple: number;
    actorErpId: string | null;
    visibleBranch: string | null;
}

export interface ConfirmabilityHarness {
    h: ReserveOrderHarness;
    world: ConfirmWorld;
    build(): ConfirmServices;
}

export interface ConfirmServices {
    confirmability: OrderConfirmabilityService;
    reservations: ReservationService;
}

export function useConfirmabilityHarness(schemaKey: string): ConfirmabilityHarness {
    const h = useReserveOrderHarness(schemaKey, {
        entities: [PolicyM, ResultM, TermRequestM],
        entityMap: {
            CheckPolicy: PolicyM,
            CheckResult: ResultM,
            ReservationTermRequest: TermRequestM,
        },
    });
    const world: ConfirmWorld = {
        failing: new Set(),
        counterparty: true,
        contract: true,
        multiple: 1,
        actorErpId: 'erp-user',
        visibleBranch: null,
    };

    function build(): ConfirmServices {
        const registry = new CheckRegistry();
        const policies = new CheckPolicyService(
            h.connection,
            registry,
            { publish: () => undefined } as never,
            {} as never,
        );
        const checks = new ChecksService(h.connection, registry, policies);
        registry.registerSubjectType<{ orderId: string }>({
            type: 'order',
            stages: ['checkout', 'pre-reserve', 'pre-send-to-erp', 'on-edit'],
            allowedConsequences: ['info', 'warn', 'hold'],
            loadSubject: async (_ctx, orderId) => ({ orderId }),
            lockKey: id => `reserve-order:${id}`,
            visibleSubjectIds: async (_ctx, ids) => new Set(ids),
        });
        const providers = [
            ['hold', 'pre-reserve', false],
            ['send-only', 'pre-send-to-erp', true],
            ['checkout-hold', 'checkout', false],
            ['throw', 'pre-reserve', false],
        ] as const;
        for (const [name, stage, sendOnly] of providers) {
            registry.registerCheck({
                code: `test.${name}`,
                subjectType: 'order',
                stages: [stage],
                sendOnly,
                description: name,
                defaultConsequence: 'hold',
                evaluate: () => {
                    if (!world.failing.has(name)) return [];
                    if (name === 'throw') throw new Error('provider broke');
                    return [{ severity: 'error', messageKey: `test.${name}`, facts: {} }];
                },
            });
        }
        const orderChecks = new OrderChecksService(
            h.connection,
            checks,
            registry,
            {} as never,
            {
                create: async () => ({}),
            } as never,
        );
        const visibility = {
            buildReadableOrdersQuery: async () => {
                const qb = h.dataSource.getRepository(TestOrder).createQueryBuilder('o');
                if (world.visibleBranch) {
                    qb.where('o."customFieldsBranchid" = :b', { b: world.visibleBranch });
                }
                return qb;
            },
        };
        Object.assign(visibility, {
            buildVisibleOrdersQuery: visibility.buildReadableOrdersQuery,
        });
        const availability = { findBranchStockLocationIds: async () => [String(h.location.id)] };
        const counterparties = {
            getForCustomer: async () => (world.counterparty ? { id: '1' } : null),
        };
        const contracts = {
            resolveOrderContract: async () => (world.contract ? { erpId: 'contract-x' } : null),
        };
        const packaging = { requiredMultiple: async () => world.multiple };
        return {
            confirmability: new OrderConfirmabilityService(
                h.connection,
                new ReservationAccessService(visibility as never),
                { getActorErpId: async () => world.actorErpId } as never,
                availability as never,
                counterparties as never,
                contracts as never,
                packaging as never,
                orderChecks,
            ),
            reservations: new ReservationService(
                h.connection,
                { publish: () => undefined } as never,
                availability as never,
                counterparties as never,
                contracts as never,
                packaging as never,
                orderChecks,
                { clampDays: async (_c: unknown, _o: unknown, days: number) => days } as never,
                { reprice: async () => undefined } as never,
            ),
        };
    }

    return { h, world, build };
}
