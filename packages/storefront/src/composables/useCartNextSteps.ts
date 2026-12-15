import { computed, type ComputedRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useCartStore } from '../stores/cart';
import { useCartBenefitsStore } from '../stores/cartBenefits';
import { nextBenefitText } from '../utils/nextBenefitText';
import { salesUnitOf } from './useSalesUnit';
import { usePackagesOnly } from './usePackagesOnly';

export interface CartNextStep {
    id: string;
    line: string;
    text: string;
}

// The same server steps the lines show, listed once for the whole order.
export function useCartNextSteps(): ComputedRef<CartNextStep[]> {
    const { t } = useI18n();
    const cart = useCartStore();
    const benefits = useCartBenefitsStore();
    const { packagesOnly, load } = usePackagesOnly();
    void load();
    return computed(() =>
        benefits.next.flatMap(step => {
            const line = cart.lines.find(l => l.id === step.orderLineId);
            if (!line) return [];
            const unit = salesUnitOf(line.productVariant.customFields, packagesOnly.value);
            return [
                {
                    id: step.orderLineId,
                    line: line.productVariant.product.name,
                    text: nextBenefitText(step, unit, t),
                },
            ];
        }),
    );
}
