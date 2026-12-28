import { ProductVariantPriceEntry } from './price-entry.entity';
import { DiscountRule } from './discount-rule.entity';
import {
    DiscountConditionKind,
    DiscountOperationKind,
    DiscountSetup,
    DiscountSetupProduct,
    DiscountSetupFilterTerm,
    DiscountSetupRecipient,
} from './discount-setup.entity';
import { DiscountGrant } from './discount-grant.entity';
import { GrantFloorLine } from './grant-floor-line.entity';
import { DiscountRegistryEntry } from './discount-registry-entry.entity';
import { MarketingActivity } from './marketing-activity.entity';
import { DiscountGrantRequest } from './discount-grant-request.entity';
import { GrantedDiscount } from './granted-discount.entity';
import { PriceDecisionTrace } from './price-decision-trace.entity';
import { MarketingBudgetConsumption } from './marketing-budget-consumption.entity';
import { MarketingActivityMechanic } from './marketing-activity-mechanic.entity';
import { SpecialTermsForm } from './special-terms-form/special-terms-form.entity';
import { SpecialTermsLimitRow } from './special-terms-limit.entity';

export const PRICE_ENTRY_ENTITIES = [
    ProductVariantPriceEntry,
    DiscountRule,
    DiscountSetup,
    DiscountSetupRecipient,
    DiscountSetupProduct,
    DiscountSetupFilterTerm,
    DiscountConditionKind,
    DiscountOperationKind,
    DiscountGrant,
    GrantFloorLine,
    DiscountRegistryEntry,
    MarketingActivity,
    DiscountGrantRequest,
    GrantedDiscount,
    PriceDecisionTrace,
    MarketingBudgetConsumption,
    MarketingActivityMechanic,
    SpecialTermsForm,
    SpecialTermsLimitRow,
];
