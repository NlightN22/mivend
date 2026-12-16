import { adminApi } from './client';
import {
    AdjustRebateSettlementDocument,
    RecalculateRebateSettlementDocument,
    ResendRebateSettlementDocument,
    SubmitRebateSettlementDocument,
} from './generated/graphql';

export type RebateReviewAction = 'submit' | 'adjust' | 'recalculate' | 'resend';

export interface RebateReviewRequest {
    action: RebateReviewAction;
    uuid: string;
    revision: number;
    text: string;
    // Signed, minor units; only for an adjustment.
    amount: number;
    // Growth only: read the base again before recalculating.
    rereadBase?: boolean;
}

export async function sendRebateReview(request: RebateReviewRequest): Promise<void> {
    const { action, uuid, revision, text, amount, rereadBase } = request;
    if (action === 'submit') await adminApi(SubmitRebateSettlementDocument, { uuid, revision });
    else if (action === 'adjust')
        await adminApi(AdjustRebateSettlementDocument, { uuid, revision, amount, reason: text });
    else if (action === 'resend') await adminApi(ResendRebateSettlementDocument, { uuid });
    else await adminApi(RecalculateRebateSettlementDocument, { uuid, revision, rereadBase });
}
