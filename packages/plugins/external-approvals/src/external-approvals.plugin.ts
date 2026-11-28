import { LanguageCode, PluginCommonModule, VendurePlugin } from '@vendure/core';

import { DEFAULT_APPROVAL_STATE } from './approval-state';
import { ExternalApprovalRequest } from './entities/external-approval-request.entity';
import { ExternalApprovalResult } from './entities/external-approval-result.entity';

declare module '@vendure/core' {
    interface CustomOrderFields {
        approvalState?: string;
        approvalReason?: string | null;
    }
}

@VendurePlugin({
    imports: [PluginCommonModule],
    entities: [ExternalApprovalRequest, ExternalApprovalResult],
    configuration: config => {
        config.customFields.Order = [
            ...(config.customFields.Order ?? []),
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
        ];
        return config;
    },
    compatibility: '>0.0.0',
})
export class ExternalApprovalsPlugin {}
