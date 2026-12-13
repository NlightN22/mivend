import { ContractLimitApprovalRequestService } from './contract-limit/contract-limit-request.service';
import { ContractLimitRequestSenderService } from './contract-limit/contract-limit-request-sender.service';
import { ContractLimitResultHandler } from './contract-limit/contract-limit-result.handler';
import { ContractLimitContextService } from './contract-limit/contract-limit-context.service';
import { CreditQualityService } from './contract-limit/credit-quality.service';
import { ExternalContractLimitApprovalRequest } from './entities/external-contract-limit-approval-request.entity';
import { ExternalPartnerCreditApprovalRequest } from './entities/external-partner-credit-approval-request.entity';
import { PartnerCreditApprovalRequestService } from './partner-credit/partner-credit-request.service';
import { PartnerCreditRequestSenderService } from './partner-credit/partner-credit-request-sender.service';
import { PartnerCreditResultHandler } from './partner-credit/partner-credit-result.handler';

export const creditLimitEntities = [
    ExternalContractLimitApprovalRequest,
    ExternalPartnerCreditApprovalRequest,
];

export const creditLimitProviders = [
    CreditQualityService,
    ContractLimitContextService,
    ContractLimitApprovalRequestService,
    ContractLimitRequestSenderService,
    ContractLimitResultHandler,
    PartnerCreditApprovalRequestService,
    PartnerCreditRequestSenderService,
    PartnerCreditResultHandler,
];
