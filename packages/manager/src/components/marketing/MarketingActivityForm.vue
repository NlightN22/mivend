<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvCheckbox,
    MvDateRangeField,
    MvFormField,
    MvInput,
    MvMultiSelect,
    MvNotice,
    MvSelect,
} from '@mivend/ui-kit';
import { useMarketingForm } from '../../composables/useMarketingForm';
import { usePriceTypeNames } from '../../composables/usePriceTypeNames';
import type { MarketingFormField } from '../../utils/marketingFormValidation';
import FormDraftNotice from '../commercial-terms/FormDraftNotice.vue';
import MarketingActivityAudienceFields from './MarketingActivityAudienceFields.vue';
import MarketingActivityGoalFields from './MarketingActivityGoalFields.vue';
import MarketingActivityMechanicFields from './MarketingActivityMechanicFields.vue';
import MarketingActivitySummary from './MarketingActivitySummary.vue';
import DocumentTemplatePicker from '../document-template/DocumentTemplatePicker.vue';
import TemplateRangeHint from '../document-template/TemplateRangeHint.vue';

const props = defineProps<{ partnerId?: string }>();
const emit = defineEmits<{ created: [id: string]; cancel: [] }>();
const { t } = useI18n();
const root = ref<HTMLElement | null>(null);

function focusField(field: MarketingFormField): void {
    root.value
        ?.querySelector<HTMLElement>(
            `[data-field="${field}"] :is(input, select, textarea, button:not([type="submit"]))`,
        )
        ?.focus();
}

const m = useMarketingForm(focusField, props.partnerId);
const { form } = m;
const typeNames = usePriceTypeNames();
onMounted(() => void typeNames.load());
const percentRule = computed(() => m.templates.state('discountPercent'));
const basisRule = computed(() => m.templates.state('basis'));
const err = (field: MarketingFormField): string =>
    m.errors.value[field] ? t(`marketing.form.errors.${m.errors.value[field]}`) : '';

async function submit(): Promise<void> {
    const id = await m.submit();
    if (id) emit('created', id);
}
const allTypes = computed(
    () => m.priceTypes.value.length > 0 && form.priceTypeCodes.length === m.priceTypes.value.length,
);

function choosePriceTypes(codes: string[]): void {
    form.priceTypeCodes = [...codes];
    form.priceTypeCode = codes[0] ?? '';
    m.clearError('priceTypeCode');
}
</script>

<template>
    <form ref="root" class="marketing-form" novalidate @submit.prevent="submit">
        <FormDraftNotice
            v-if="m.restored.value"
            :disabled="m.submitting.value"
            @discard="m.discardDraft"
        />

        <MvNotice v-if="m.summary.value.length" variant="error">
            <p class="marketing-form__summary-title">{{ t('marketing.form.errorSummary') }}</p>
            <ul class="marketing-form__summary">
                <li v-for="item in m.summary.value" :key="item.field">
                    <a href="#" @click.prevent="focusField(item.field)">{{ item.message }}</a>
                </li>
            </ul>
        </MvNotice>

        <DocumentTemplatePicker
            v-model="form.templateUuid"
            :state="m.templates"
            :error="err('templateUuid')"
        />

        <MvFormField
            data-field="title"
            :label="t('marketing.form.name')"
            :error="err('title')"
            required
        >
            <MvInput
                size="sm"
                :model-value="form.title"
                :maxlength="200"
                :error="!!err('title')"
                :placeholder="t('marketing.form.nameHint')"
                @update:model-value="
                    form.title = $event;
                    m.clearError('title');
                "
            />
        </MvFormField>

        <MarketingActivityAudienceFields :state="m" />

        <MarketingActivityGoalFields :state="m" />

        <div class="marketing-form__grid">
            <MvFormField
                data-field="priceTypeCode"
                :label="t('marketing.form.priceType')"
                :error="err('priceTypeCode')"
                required
            >
                <MvCheckbox
                    :model-value="allTypes"
                    :label="t('marketing.form.allPriceTypes')"
                    @update:model-value="choosePriceTypes($event ? m.priceTypes.value : [])"
                />
                <MvMultiSelect
                    :model-value="form.priceTypeCodes"
                    :error="!!err('priceTypeCode')"
                    :options="
                        m.priceTypes.value.map(p => ({
                            value: p,
                            label: typeNames.names.value.get(p) ?? p,
                        }))
                    "
                    @update:model-value="choosePriceTypes"
                />
            </MvFormField>
            <MvFormField
                v-if="!m.quantityKind.value && !m.byProducts.value"
                data-field="facetCode"
                :label="t('marketing.form.productGroup')"
                :error="err('facetCode')"
                required
            >
                <MvSelect
                    :model-value="form.facetCode"
                    :error="!!err('facetCode')"
                    :options="[
                        { value: '', label: t('marketing.form.selectProperty') },
                        ...m.facets.value.map(f => ({ value: f.code, label: f.name })),
                    ]"
                    @update:model-value="m.pickFacet"
                />
            </MvFormField>
            <MvFormField
                v-if="!m.quantityKind.value && !m.byProducts.value"
                data-field="facetValueCode"
                :label="t('marketing.form.value')"
                :error="err('facetValueCode')"
                required
            >
                <MvSelect
                    :model-value="form.facetValueCode"
                    :error="!!err('facetValueCode')"
                    :options="[
                        { value: '', label: t('marketing.form.selectValue') },
                        ...m.facetValueOptions.value,
                    ]"
                    @update:model-value="
                        form.facetValueCode = $event;
                        m.clearError('facetValueCode');
                    "
                />
            </MvFormField>
            <MvFormField
                v-if="form.benefitType === 'additional-discount' && !percentRule.hidden"
                data-field="percent"
                :label="t('marketing.form.percent')"
                :error="err('percent')"
                required
            >
                <MvInput
                    size="sm"
                    type="number"
                    :model-value="form.percent"
                    :error="!!err('percent')"
                    :disabled="percentRule.locked"
                    @update:model-value="
                        form.percent = $event;
                        m.clearError('percent');
                    "
                />
                <TemplateRangeHint :state="percentRule" />
            </MvFormField>
            <MvFormField data-field="period" class="marketing-form__period" :error="err('period')">
                <MvDateRangeField
                    v-model:from="form.periodFrom"
                    v-model:to="form.periodTo"
                    :from-label="t('marketing.form.periodFrom')"
                    :to-label="t('marketing.form.periodTo')"
                    :from-error="!!err('period') && !form.periodFrom"
                    :to-error="!!err('period')"
                    @update:from="m.clearError('period')"
                    @update:to="m.clearError('period')"
                />
            </MvFormField>
        </div>

        <MarketingActivityMechanicFields :state="m" />

        <MvFormField
            v-if="!basisRule.hidden"
            data-field="justification"
            :label="t('marketing.form.justification')"
            :error="err('justification')"
            required
        >
            <textarea
                v-model="form.justification"
                class="marketing-form__textarea"
                :class="{ 'marketing-form__textarea--error': err('justification') }"
                :aria-invalid="!!err('justification') || undefined"
                :disabled="basisRule.locked"
                rows="3"
                :placeholder="t('marketing.form.justificationHint')"
                @input="m.clearError('justification')"
            />
        </MvFormField>

        <MarketingActivitySummary :state="m" />

        <MvNotice v-if="m.serverError.value" variant="error">{{ m.serverError.value }}</MvNotice>

        <div class="marketing-form__actions">
            <MvButton native-type="submit" :loading="m.submitting.value">{{
                t('marketing.form.submit')
            }}</MvButton>
            <button type="button" class="marketing-form__cancel" @click="emit('cancel')">
                {{ t('marketing.form.cancel') }}
            </button>
        </div>
    </form>
</template>

<style scoped>
.marketing-form {
    display: flex;
    flex-direction: column;
    gap: 14px;
}

.marketing-form__summary-title {
    margin: 0 0 6px;
    font-weight: 700;
}

.marketing-form__summary {
    margin: 0;
    padding-left: 18px;
}

.marketing-form__grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 14px;
}

.marketing-form__period {
    grid-column: span 2;
}

.marketing-form__textarea {
    box-sizing: border-box;
    width: 100%;
    border: 1px solid var(--el-border-color);
    border-radius: var(--app-radius-md, 12px);
    padding: 10px 12px;
    font-family: inherit;
    font-size: 14px;
    resize: vertical;
}

.marketing-form__textarea--error {
    border-color: var(--app-danger-btn);
}

.marketing-form__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
}

.marketing-form__cancel {
    background: none;
    border: none;
    color: var(--el-text-color-secondary);
    font-size: 13px;
    cursor: pointer;
}

@media (max-width: 640px) {
    .marketing-form__grid {
        grid-template-columns: minmax(0, 1fr);
    }

    .marketing-form__period {
        grid-column: auto;
    }
}
</style>
