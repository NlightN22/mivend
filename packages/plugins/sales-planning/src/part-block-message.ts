import type { SubmitBlock } from './part-rules';

export function blockMessage(block: SubmitBlock): string {
    const messages: Record<SubmitBlock, string> = {
        NOT_ANCHOR:
            'Only a company, distribution, department, head or manager line can be submitted',
        NOT_OWNER: 'Not your line',
        NOT_DRAFT: 'Only a draft plan can be submitted',
        SUBMITTED: 'The part is already submitted',
        APPROVED: 'The part is already approved',
        EMPTY: 'The part has no lines below its line',
        NO_TOTAL: 'The part has no total: set the amount of its line first',
        KPI_NOT_APPROVABLE:
            'The KPI of the part is money with no turnover or gross profit fact source and cannot be approved',
        CHILDREN_NOT_APPROVED: 'The parts below must be approved first',
    };
    return messages[block];
}

export const partBlockCode = (block: SubmitBlock): string => `PART_${block}`;
