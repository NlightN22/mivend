import { beforeEach } from 'vitest';
import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn } from 'typeorm';

import { ReservationSettings } from '../../reservation-settings';
import { SoftReservationService } from '../../soft-reservation.service';
import { ReservationFailureService } from '../../reservation-failure.service';
import { ReservationTermApplyService } from '../../term/reservation-term-apply.service';
import { addDays, localDate } from '../../term/reservation-term-dates';
import { ReservationTermService } from '../../term/reservation-term.service';
import {
    mockCtx,
    TestOrder,
    TestOrderLine,
    TestReservation,
    TestStockLevel,
    useReserveOrderHarness,
} from './reserve-order.harness';

@Entity('reservation_term_request')
@Index(['orderId'], { unique: true, where: `"status" = 'submitted'` })
export class TestTermRequest {
    @PrimaryGeneratedColumn() id!: number;
    @CreateDateColumn() createdAt!: Date;
    @Column({ type: 'varchar' }) orderId!: string;
    @Column({ type: 'varchar', unique: true }) number!: string;
    @Column({ type: 'varchar' }) kind!: string;
    @Column({ type: 'varchar' }) status!: string;
    @Column({ type: 'int' }) version!: number;
    @Column({ type: 'int' }) requestedDays!: number;
    @Column({ type: 'int' }) totalDays!: number;
    @Column({ type: 'timestamp', nullable: true }) currentExpiresAt!: Date | null;
    @Column({ type: 'timestamp', nullable: true }) targetExpiresAt!: Date | null;
    @Column({ type: 'boolean' }) prepaid!: boolean;
    @Column({ type: 'text', nullable: true }) justification!: string | null;
    @Column({ type: 'varchar' }) requestedByAdministratorId!: string;
    @Column({ type: 'varchar' }) initiatorErpId!: string;
    @Column({ type: 'text', nullable: true }) statusReason!: string | null;
    @Column({ type: 'varchar', nullable: true }) failureCode!: string | null;
    @Column({ type: 'varchar', nullable: true }) applyOutcome!: string | null;
    @Column({ type: 'varchar', nullable: true }) approvalId!: string | null;
    @Column({ type: 'timestamp', nullable: true }) decidedAt!: Date | null;
}

const history = { createHistoryEntryForOrder: async () => undefined };

export const dateIn = (days: number): string => localDate(addDays(new Date(), days));

export function useReservationTerms(name: string) {
    const h = useReserveOrderHarness(name, {
        entities: [TestTermRequest],
        entityMap: { ReservationTermRequest: TestTermRequest },
    });

    const enqueued: number[] = [];

    const soft = (): SoftReservationService =>
        new SoftReservationService(
            h.connection,
            { findBranchStockLocationIds: async () => [String(h.location.id)] } as never,
            { getForCustomer: async () => ({ erpId: 'counterparty-x' }) } as never,
            { resolveOrderContract: async () => ({ erpId: 'contract-x' }) } as never,
            { requiredMultiple: async () => 1 } as never,
            new ReservationSettings({}),
        );

    const terms = (): ReservationTermService =>
        new ReservationTermService(
            h.connection,
            { publish: () => undefined } as never,
            { getActorErpId: async () => 'staff-1' } as never,
            history as never,
            h.service,
            { findBranchStockLocationIds: async () => [String(h.location.id)] } as never,
            { getForCustomer: async () => ({ erpId: 'counterparty-x' }) } as never,
            { resolveOrderContract: async () => ({ erpId: 'contract-x' }) } as never,
            { requiredMultiple: async () => 1 } as never,
            { isHeld: async () => false } as never,
            { isPrepaid: async () => true } as never,
            {
                enqueue: async (_ctx: unknown, id: number) => {
                    enqueued.push(id);
                },
            } as never,
            soft(),
        );

    const apply = (): ReservationTermApplyService =>
        new ReservationTermApplyService(
            h.connection,
            { publish: () => undefined } as never,
            history as never,
            h.service,
            new ReservationFailureService(
                h.connection,
                { send: async () => null } as never,
                { managerOf: async () => null } as never,
            ),
        );

    const requests = (): Promise<TestTermRequest[]> =>
        h.dataSource.getRepository(TestTermRequest).find({ order: { id: 'ASC' } });
    const rows = (orderId: string): Promise<TestReservation[]> =>
        h.dataSource.getRepository(TestReservation).find({ where: { orderId } });

    async function seedOrder(): Promise<string> {
        await h.dataSource.getRepository(TestStockLevel).save({
            productVariantId: 'variant-1',
            stockLocationId: h.location.id,
            stockOnHand: 10,
            stockAllocated: 0,
        });
        const order = await h.dataSource
            .getRepository(TestOrder)
            .save({ customerId: 'customer-1', customFields: { branchId: 'branch-1' } });
        await h.dataSource.getRepository(TestOrderLine).save({
            orderId: order.id,
            productVariantId: 'variant-1',
            productVariantEntityId: h.productVariant.id,
            quantity: 2,
        });
        return order.id;
    }

    async function reserved(days = 3): Promise<string> {
        const id = await seedOrder();
        await h.service.reserveOrder(mockCtx, id, days, 'auto-prepaid');
        return id;
    }

    const approve = (
        requestId: number,
        version = 1,
    ): ReturnType<ReservationTermApplyService['applyDecision']> =>
        apply().applyDecision(mockCtx, { requestId, version, outcome: 'approved', comment: null });

    beforeEach(async () => {
        enqueued.length = 0;
        await h.dataSource.query('TRUNCATE reservation_term_request RESTART IDENTITY');
    });

    return { h, enqueued, terms, apply, requests, rows, seedOrder, reserved, approve };
}
