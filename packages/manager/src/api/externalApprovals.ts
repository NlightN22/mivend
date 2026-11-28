import { adminApi } from './client';
import {
    ExternalApprovalHealthDocument,
    type ExternalApprovalHealthQuery,
} from './generated/graphql';

export type ExternalApprovalHealth = ExternalApprovalHealthQuery['externalApprovalHealth'];
export type ExternalApprovalProblem = ExternalApprovalHealth['problems'][number];

export async function fetchExternalApprovalHealth(): Promise<ExternalApprovalHealth> {
    return (await adminApi(ExternalApprovalHealthDocument)).externalApprovalHealth;
}
