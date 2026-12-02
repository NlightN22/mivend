import { adminApi } from './client';
import { ResendOrderApprovalRequestDocument } from './generated/graphql';

export async function resendApprovalRequest(orderId: string): Promise<boolean> {
    const data = await adminApi(ResendOrderApprovalRequestDocument, { orderId });
    return data.resendOrderApprovalRequest;
}
