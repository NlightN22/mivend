import type { RequestContext } from '@vendure/core';
import type { ApprovalReasonCode } from 'shared';

import type { ApprovalState } from './approval-state';

export const APPROVAL_KINDS = Symbol('APPROVAL_KINDS');

export interface ApprovalBodyOptions {
    sourceId: string;
    managerPublicUrl?: string;
}

export type ApprovalKindLoad =
    | {
          required: false;
          reason: string;
          // The order cannot be requested yet and waits for a manager's decision instead.
          managerDecision?: {
              orderId: number;
              approvalState: ApprovalState;
              code: ApprovalReasonCode;
          };
      }
    | {
          required: true;
          orderId: number;
          orderUuid: string;
          approvalState: ApprovalState;
          facts: unknown;
      };

export interface ApprovalKind {
    readonly approvalType: string;
    load(
        ctx: RequestContext,
        orderId: number | string,
        explicitPrepayment?: boolean,
    ): Promise<ApprovalKindLoad>;
    // Optional facts read outside the approval lock and transaction, only when a new version is plausible; they never change the body hash.
    enrich?(ctx: RequestContext, facts: unknown, options: ApprovalBodyOptions): Promise<unknown>;
    buildBody(facts: unknown, version: number, options: ApprovalBodyOptions): object;
    findUnrequested(ctx: RequestContext, limit: number): Promise<number[]>;
}
