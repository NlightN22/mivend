import type { Type } from '@nestjs/common';
import type { Injector } from '@vendure/core';

import { CommitmentWarningSenderService } from '../commitment-warning/commitment-warning-sender.service';
import { CommitmentDecisionSenderService } from '../commitment-decision/commitment-decision-sender.service';
import { NonFulfilmentSenderService } from '../commitment-non-fulfilment/non-fulfilment-sender.service';
import { ContractLimitRequestSenderService } from '../contract-limit/contract-limit-request-sender.service';
import { ContractTermSenderService } from '../contract-term/contract-term-sender.service';
import { CreditTermRequestSenderService } from '../credit-term/credit-term-request-sender.service';
import { GrantRequestSenderService } from '../grant/grant-request-sender.service';
import { PartnerCreditRequestSenderService } from '../partner-credit/partner-credit-request-sender.service';
import { PartnerEmptySenderService } from '../partner-empty/partner-empty-sender.service';
import { PartnerFollowupSenderService } from '../partner-followup/partner-followup-sender.service';
import { PlanCancelSenderService } from '../plan-cancel/plan-cancel-sender.service';
import { PlanRequestSenderService } from '../plan/plan-request-sender.service';
import { PlanReviewSenderService } from '../plan-review/plan-review-sender.service';
import { RebateAgreementRequestSenderService } from '../rebate-agreement/rebate-agreement-request-sender.service';
import { RebateRequestCancelService } from '../rebate-agreement/rebate-request-cancel.service';
import { RequestCancelSenderService } from '../request-cancel-sender.service';
import { RequestSenderService } from '../request-sender.service';
import { ReservationTermCancelService } from '../reservation-term/reservation-term-cancel.service';
import { ReservationTermSenderService } from '../reservation-term/reservation-term-sender.service';
import { SignedCopyNoticeSenderService } from '../signed-copy-notice/signed-copy-notice-sender.service';
import { SliceSetSenderService } from '../slice-set/slice-set-sender.service';
import { TerritoryTaskSenderService } from '../territory-task/territory-task-sender.service';
import { TransferCancelSenderService } from '../transfer/transfer-cancel-sender.service';
import { TransferRequestSenderService } from '../transfer/transfer-request-sender.service';

type Processor = { processDue(): Promise<object> };
type ProcessorClass = Type<Processor>;

// One entry per former sender task; a group runs in order, groups run side by side as the tasks did.
export const SENDER_GROUPS: ReadonlyArray<{ id: string; senders: ProcessorClass[] }> = [
    { id: 'approval', senders: [RequestSenderService, RequestCancelSenderService] },
    {
        id: 'plan',
        senders: [PlanRequestSenderService, PlanCancelSenderService, SliceSetSenderService],
    },
    { id: 'transfer', senders: [TransferRequestSenderService, TransferCancelSenderService] },
    { id: 'grant', senders: [GrantRequestSenderService] },
    { id: 'credit-term', senders: [CreditTermRequestSenderService] },
    { id: 'contract-limit', senders: [ContractLimitRequestSenderService] },
    { id: 'partner-credit', senders: [PartnerCreditRequestSenderService] },
    {
        id: 'rebate-agreement',
        senders: [RebateAgreementRequestSenderService, RebateRequestCancelService],
    },
    {
        id: 'reservation-term',
        senders: [ReservationTermSenderService, ReservationTermCancelService],
    },
    { id: 'plan-review', senders: [PlanReviewSenderService] },
    { id: 'commitment-decision', senders: [CommitmentDecisionSenderService] },
    { id: 'commitment-warning', senders: [CommitmentWarningSenderService] },
    { id: 'non-fulfilment', senders: [NonFulfilmentSenderService] },
    { id: 'contract-term', senders: [ContractTermSenderService] },
    { id: 'partner-followup', senders: [PartnerFollowupSenderService] },
    { id: 'signed-copy-notice', senders: [SignedCopyNoticeSenderService] },
    { id: 'partner-empty', senders: [PartnerEmptySenderService] },
    { id: 'territory-task', senders: [TerritoryTaskSenderService] },
];

export async function runSenderGroup(injector: Injector, senders: ProcessorClass[]): Promise<void> {
    for (const sender of senders) await injector.get(sender).processDue();
}
