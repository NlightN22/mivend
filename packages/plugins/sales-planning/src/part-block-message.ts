import type { SubmitBlock } from './part-rules';

export function blockMessage(block: SubmitBlock): string {
    const messages: Record<SubmitBlock, string> = {
        DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE:
            'DISTRIBUTION_PLAN_APPROVAL_NOT_AVAILABLE: a distribution plan cannot be sent for approval yet',
        NOT_ANCHOR: 'Only a company, department, head or manager line can be submitted',
        NOT_OWNER: 'Not your line',
        NOT_DRAFT: 'Only a draft plan can be submitted',
        SUBMITTED: 'The part is already submitted',
        APPROVED: 'The part is already approved',
        EMPTY: 'The part has no lines below its line',
        CHILDREN_NOT_APPROVED: 'The parts below must be approved first',
    };
    return messages[block];
}
