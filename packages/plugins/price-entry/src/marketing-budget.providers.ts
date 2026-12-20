import { registerNotificationTypes } from '@mivend/plugin-notification';

import {
    MARKETING_BUDGET_NOTIFICATION_TYPE,
    MarketingBudgetNotice,
} from './marketing-budget-notice';
import { MarketingBudgetService } from './marketing-budget.service';

export const marketingBudgetProviders = [
    MarketingBudgetService,
    MarketingBudgetNotice,
    registerNotificationTypes([MARKETING_BUDGET_NOTIFICATION_TYPE]),
];
