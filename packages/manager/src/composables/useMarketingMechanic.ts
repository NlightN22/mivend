import { computed, watch, type ComputedRef } from 'vue';
import { ladderToValue, type LadderForm } from '../utils/ladderForm';
import {
    bundleToValue,
    giftToValue,
    type BundleForm,
    type GiftForm,
} from '../utils/giftBundleForm';
import type { DocumentTemplateState } from './useDocumentTemplate';

interface MechanicForm {
    benefitType: string;
    percent: string;
    ladder: LadderForm;
    gift: GiftForm;
    bundle: BundleForm;
}

export interface MarketingMechanic {
    mechanics: ComputedRef<string[]>;
    quantityKind: ComputedRef<'gift' | 'bundle' | null>;
    // Gifts and bundles have no template yet: a required or chosen template takes them off.
    quantityLocked: ComputedRef<boolean>;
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
                : ['additional-discount', 'ladder', 'gift', 'bundle']),
    );
    const quantityKind = computed(() =>
        form.benefitType === 'gift' || form.benefitType === 'bundle' ? form.benefitType : null,
    );
    watch(quantityLocked, locked => {
        if (locked && quantityKind.value) form.benefitType = 'additional-discount';
    });
    function input(): Record<string, unknown> {
        if (form.benefitType === 'gift') return { gift: giftToValue(form.gift) };
        if (form.benefitType === 'bundle') return { bundle: bundleToValue(form.bundle) };
        if (form.benefitType === 'ladder') return { ladder: ladderToValue(form.ladder) };
        return { percent: Number(form.percent) };
    }
    return { mechanics, quantityKind, quantityLocked, input };
}
