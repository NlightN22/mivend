import { LanguageCode } from '@vendure/core';
import type { CustomFieldConfig } from '@vendure/core';

import { DEFAULT_APPROVAL_STATE } from './approval-state';

declare module '@vendure/core' {
    interface CustomOrderFields {
        approvalState?: string;
        approvalReason?: string | null;
        approvalDetail?: string | null;
    }
}

export const APPROVAL_ORDER_FIELDS: CustomFieldConfig[] = [
    {
        name: 'approvalState',
        type: 'string' as const,
        nullable: false,
        defaultValue: DEFAULT_APPROVAL_STATE,
        public: false,
        readonly: true,
        label: [{ languageCode: LanguageCode.en, value: 'Approval state' }],
        description: [
            {
                languageCode: LanguageCode.en,
                value: 'NOT_REQUIRED | AWAITING_APPROVAL | NEEDS_MANAGER_DECISION | APPROVED — see docs/order-flow.md.',
            },
        ],
    },
    {
        name: 'approvalReason',
        type: 'text' as const,
        nullable: true,
        public: false,
        readonly: true,
        label: [{ languageCode: LanguageCode.en, value: 'Approval reason' }],
    },
    {
        name: 'approvalDetail',
        type: 'text' as const,
        nullable: true,
        public: false,
        readonly: true,
        label: [{ languageCode: LanguageCode.en, value: 'Approval detail' }],
    },
];
