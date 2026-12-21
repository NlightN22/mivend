import { computed, watch, type ComputedRef } from 'vue';
import { ladderToValue, type LadderForm } from '../utils/ladderForm';
import {
    bundleToValue,
    giftToValue,
    type BundleForm,
    type GiftForm,
} from '../utils/giftBundleForm';
import { toMinorUnits } from '../components/special-terms/benefit';
import type { DocumentTemplateState } from './useDocumentTemplate';

interface MechanicForm {
    benefitType: string;
    percent: string;
    ladder: LadderForm;
    gift: GiftForm;
    bundle: BundleForm;
    fixedPrice: string;
    productIds: string[];
}

export interface MarketingMechanic {
    mechanics: ComputedRef<string[]>;
    quantityKind: ComputedRef<'gift' | 'bundle' | null>;
    // Gifts and bundles have no template yet: a required or chosen template takes them off.
    quantityLocked: ComputedRef<boolean>;
    // A fixed price on chosen products names no product group.
    byProducts: ComputedRef<boolean>;
    input: () => Record<string, unknown>;
}

export function useMarketingMechanic(
    form: MechanicForm,
    templates: DocumentTemplateState,
): MarketingMechanic {
    const quantityLocked = computed(
        () => templates.options.value.required || !!templates.selected.value,
    );
    const mechanics = computed(
        () =>
            templates.selected.value?.benefitTypes ??
            (quantityLocked.value
                ? ['additional-discount', 'ladder']
                : ['additional-discount', 'ladder', 'gift', 'bundle', 'fixed-price']),
    );
    const quantityKind = computed(() =>
        form.benefitType === 'gift' || form.benefitType === 'bundle' ? form.benefitType : null,
    );
    watch(quantityLocked, locked => {
        if (locked && quantityKind.value) form.benefitType = 'additional-discount';
    });
    const byProducts = computed(
        () => form.benefitType === 'fixed-price' && form.productIds.length > 0,
    );
    function input(): Record<string, unknown> {
        if (form.benefitType === 'gift') return { gift: giftToValue(form.gift) };
        if (form.benefitType === 'bundle') return { bundle: bundleToValue(form.bundle) };
        if (form.benefitType === 'fixed-price') {
            return {
                fixedPrice: toMinorUnits(form.fixedPrice),
                productIds: form.productIds.length ? form.productIds : null,
            };
        }
        if (form.benefitType === 'ladder') return { ladder: ladderToValue(form.ladder) };
        return { percent: Number(form.percent) };
    }
    return { mechanics, quantityKind, quantityLocked, byProducts, input };
}
