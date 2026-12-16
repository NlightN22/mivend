<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvNotice, MvSelect, MvSkeleton } from '@mivend/ui-kit';
import { OVERLAP_MODES, type OverlapTarget } from '../../api/rebateOverlap';
import { useRebateOverlapRequest } from '../../composables/useRebateOverlapRequest';
import { formatMoney } from '../../i18n/format';

const props = defineProps<{ target: OverlapTarget }>();
const emit = defineEmits<{ close: []; sent: [] }>();
const { t } = useI18n();
const { preview, mode, cap, busy, sent, failure, submit } = useRebateOverlapRequest(
    props.target,
    () => emit('sent'),
);
const options = computed(() =>
    OVERLAP_MODES.map(value => ({ value, label: t(`partners.rebate.overlap.mode.${value}`) })),
);
</script>

<template>
    <section class="overlap-request" data-testid="rebate-overlap-request">
        <h4 class="overlap-request__title">{{ t('partners.rebate.overlap.title') }}</h4>
        <MvNotice v-if="sent" variant="info" data-testid="rebate-overlap-sent">{{
            t('partners.rebate.overlap.sent')
        }}</MvNotice>
        <MvSkeleton v-else-if="!preview && !failure" />
        <template v-else-if="preview">
            <p class="overlap-request__hint">{{ t('partners.rebate.overlap.hint') }}</p>
            <ul class="overlap-request__docs">
                <li v-for="d in preview.documents" :key="d.uuid">
                    № {{ d.number }} ·
                    {{
                        d.maxAmount == null
                            ? t('partners.rebate.overlap.noMaximum')
                            : formatMoney(d.maxAmount, preview.currency)
                    }}
                </li>
            </ul>
            <p class="overlap-request__total" data-testid="rebate-overlap-total">
                {{
                    preview.totalPayout == null
                        ? t('partners.rebate.overlap.totalUnknown')
                        : t('partners.rebate.overlap.total', {
                              amount: formatMoney(preview.totalPayout, preview.currency),
                          })
                }}
            </p>
            <MvFormField :label="t('partners.rebate.overlap.policy')">
                <MvSelect v-model="mode" :options="options" />
            </MvFormField>
            <p v-if="mode === 'priority'" class="overlap-request__hint">
                {{ t('partners.rebate.overlap.priorityHint') }}
            </p>
            <MvFormField
                v-if="mode === 'cap'"
                :label="
                    t('partners.rebate.overlap.cap', {
                        max: preview.templateMaxRatePercent ?? '-',
                    })
                "
            >
                <MvInput v-model="cap" inputmode="decimal" />
            </MvFormField>
            <div class="overlap-request__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('partners.rebate.form.close')
                }}</MvButton>
                <MvButton
                    native-type="button"
                    :loading="busy"
                    data-testid="rebate-overlap-submit"
                    @click="submit"
                    >{{ t('partners.rebate.overlap.request') }}</MvButton
                >
            </div>
        </template>
        <MvNotice v-if="failure" variant="warning" data-testid="rebate-overlap-error">{{
            failure
        }}</MvNotice>
    </section>
</template>

<style scoped>
.overlap-request {
    display: grid;
    gap: 10px;
    padding: 12px 0;
    max-width: 480px;
}

.overlap-request__title {
    margin: 0;
    font-size: 14px;
}

.overlap-request__hint {
    margin: 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

.overlap-request__docs {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
}

.overlap-request__total {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
}

.overlap-request__actions {
    display: flex;
    gap: 8px;
}
</style>
