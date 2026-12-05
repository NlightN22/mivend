import { adminApi } from './client';
import {
    AvailableStockDocument,
    ConfirmOrderDocument,
    ExtendOrderReservationDocument,
    OrderConfirmabilityDocument,
    OrderContractsDocument,
    OrderReservationEndsDocument,
    OrderReservationTermRequestsDocument,
    ResendReservationTermRequestDocument,
    OrderReservationDetailsDocument,
    OrderReservationsDocument,
    SetOrderContractDocument,
    ReleaseOrderReservationDocument,
    type OrderConfirmabilityQuery,
    type OrderContractOptionFieldsFragment,
    type OrderReservationDetailsQuery,
    type OrderReservationFieldsFragment,
    type ReservationTermRequestFieldsFragment,
} from './generated/graphql';

export type OrderReservationDetail =
    OrderReservationDetailsQuery['orderReservationDetails'][number];

export async function fetchOrderReservationDetails(
    orderId: string,
): Promise<OrderReservationDetail[]> {
    return (await adminApi(OrderReservationDetailsDocument, { orderId })).orderReservationDetails;
}

export type ReservationStatus = 'active' | 'soft' | 'released' | 'expired';

export type OrderReservation = Omit<OrderReservationFieldsFragment, 'status'> & {
    status: ReservationStatus;
};

export async function fetchOrderReservations(orderId: string): Promise<OrderReservation[]> {
    const result = await adminApi(OrderReservationsDocument, { orderId });
    return result.orderReservations as OrderReservation[];
}

export type OrderConfirmability = OrderConfirmabilityQuery['orderConfirmability'];

export async function fetchOrderConfirmability(orderId: string): Promise<OrderConfirmability> {
    return (await adminApi(OrderConfirmabilityDocument, { orderId })).orderConfirmability;
}

export async function confirmOrder(
    orderId: string,
    reservationDays: number,
    justification: string,
): Promise<OrderReservation[]> {
    const result = await adminApi(ConfirmOrderDocument, {
        orderId,
        reservationDays,
        justification: justification || null,
    });
    return result.confirmOrder as OrderReservation[];
}

export async function releaseOrderReservation(orderId: string): Promise<number> {
    const result = await adminApi(ReleaseOrderReservationDocument, { orderId });
    return result.releaseOrderReservation;
}

export type ReservationTermRequest = ReservationTermRequestFieldsFragment;

export async function extendOrderReservation(
    orderId: string,
    newEndDate: string,
    justification: string,
): Promise<ReservationTermRequest> {
    const result = await adminApi(ExtendOrderReservationDocument, {
        orderId,
        newEndDate,
        justification,
    });
    return result.extendOrderReservation;
}

export async function fetchReservationTermRequests(
    orderId: string,
): Promise<ReservationTermRequest[]> {
    return (await adminApi(OrderReservationTermRequestsDocument, { orderId }))
        .orderReservationTermRequests;
}

export async function resendReservationTermRequest(
    requestId: string,
): Promise<ReservationTermRequest> {
    return (await adminApi(ResendReservationTermRequestDocument, { requestId }))
        .resendReservationTermRequest;
}

// Order id to the latest end of its active reservation; orders without one are absent.
export async function fetchReservationEnds(orderIds: string[]): Promise<Map<string, string>> {
    if (orderIds.length === 0) return new Map();
    const result = await adminApi(OrderReservationEndsDocument, { orderIds });
    return new Map(result.orderReservationEnds.map(e => [e.orderId, e.endsAt as string]));
}

export async function fetchAvailableStock(
    productVariantId: string,
    orderId?: string,
): Promise<number> {
    const result = await adminApi(AvailableStockDocument, { productVariantId, orderId });
    return result.availableStock;
}

export type OrderContractOption = OrderContractOptionFieldsFragment;

export async function fetchOrderContracts(orderId: string): Promise<OrderContractOption[]> {
    const result = await adminApi(OrderContractsDocument, { orderId });
    return result.orderContracts;
}

export async function setOrderContract(
    orderId: string,
    contractId: string,
): Promise<OrderContractOption[]> {
    const result = await adminApi(SetOrderContractDocument, { orderId, contractId });
    return result.setOrderContract;
}
