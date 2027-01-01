const QUEUED = `status IN ('queued', 'sent') AND "nextRetryAt" <= $1`;
const TASK_QUEUED = `"sendStatus" IN ('queued', 'sent') AND "nextRetryAt" <= $1`;
const CANCEL_RETRY = `"cancelKey" IS NOT NULL AND "cancelledAt" IS NULL AND "cancelNextRetryAt" <= $1`;

// Each predicate must match at least every row its sender claims; matching more only costs a full pass.
export const DUE_SOURCES: ReadonlyArray<{ table: string; due: string }> = [
    { table: 'external_approval_request', due: `(${QUEUED}) OR (${CANCEL_RETRY})` },
    { table: 'external_plan_approval_request', due: QUEUED },
    { table: 'external_plan_cancel_request', due: QUEUED },
    { table: 'external_slice_set_request', due: QUEUED },
    {
        table: 'external_transfer_approval_request',
        due: `(${QUEUED}) OR ("cancelRequestedAt" IS NOT NULL AND "cancelSentAt" IS NULL AND "cancelNextAt" <= $1)`,
    },
    { table: 'external_grant_approval_request', due: QUEUED },
    { table: 'external_credit_term_approval_request', due: QUEUED },
    { table: 'external_contract_limit_approval_request', due: QUEUED },
    { table: 'external_partner_credit_approval_request', due: QUEUED },
    { table: 'external_commitment_non_fulfilment_request', due: QUEUED },
    {
        table: 'external_rebate_agreement_approval_request',
        due: `(${QUEUED}) OR (${CANCEL_RETRY})`,
    },
    {
        table: 'external_reservation_approval_request',
        due: `(${QUEUED}) OR (${CANCEL_RETRY})`,
    },
    { table: 'external_plan_review_task', due: TASK_QUEUED },
    { table: 'external_commitment_decision_task', due: TASK_QUEUED },
    { table: 'external_commitment_warning_task', due: TASK_QUEUED },
    { table: 'external_contract_term_task', due: TASK_QUEUED },
    { table: 'external_partner_followup_task', due: TASK_QUEUED },
    { table: 'external_signed_copy_notice_task', due: TASK_QUEUED },
    { table: 'external_partner_empty_task', due: TASK_QUEUED },
    { table: 'external_territory_task_episode', due: TASK_QUEUED },
];

export const ANY_DUE_SQL = `SELECT (${DUE_SOURCES.map(
    s => `EXISTS (SELECT 1 FROM ${s.table} WHERE ${s.due})`,
).join(' OR ')}) AS due`;
