<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFormField, MvNotice, MvSelect } from '@mivend/ui-kit';
import {
    COMMITMENT_LEVELS,
    latestEndOf,
    type SpecialTermsCaps,
} from 'shared/src/special-terms-caps';
import { fieldId } from '../../composables/useSpecialTermsForm';
import { formatDate } from '../../i18n/format';

const props = defineProps<{
    caps: SpecialTermsCaps | null;
    validFrom: string;
    error?: string;
}>();
const level = defineModel<string>('level', { required: true });
const { t } = useI18n();

const options = computed(() => [
    { value: '', label: t('specialTerms.form.commitmentLevel.unset') },
    ...COMMITMENT_LEVELS.map(l => ({
        value: l,
        label: t(`specialTerms.form.commitmentLevel.${l}`),
    })),
]);
const percentCap = computed(() => {
    const found = COMMITMENT_LEVELS.find(l => l === level.value);
    return found && props.caps ? props.caps.percentByLevel[found] : null;
});
const latestEnd = computed(() => {
    const months = props.caps?.maxMonths;
    const from = props.validFrom ? new Date(props.validFrom) : null;
    return months && from && !Number.isNaN(from.getTime()) ? latestEndOf(from, months) : null;
});
</script>

<template>
    <div :id="fieldId('commitmentLevel')" class="commitment-level">
        <MvFormField
            :label="t('specialTerms.form.fields.commitmentLevel')"
            :error="error ? t(`specialTerms.form.errors.${error}`) : undefined"
        >
            <MvSelect
                v-model="level"
                :title="t('specialTerms.form.fields.commitmentLevel')"
                :options="options"
                :error="!!error"
            />
        </MvFormField>
        <MvNotice v-if="level" variant="info">
            <template v-if="level === 'customer-signed'">
                {{ t('specialTerms.form.commitmentLevel.signedHint') }}
            </template>
            <template v-else-if="percentCap !== null">
                {{ t('specialTerms.form.commitmentLevel.capHint', { cap: percentCap }) }}
            </template>
            <template v-if="caps?.maxMonths">
                {{ ' ' }}
                {{
                    t('specialTerms.form.commitmentLevel.termHint', {
                        months: caps.maxMonths,
                    })
                }}
                <template v-if="latestEnd">
                    {{
                        t('specialTerms.form.commitmentLevel.latestEnd', {
                            date: formatDate(latestEnd.toISOString()),
                        })
                    }}
                </template>
            </template>
        </MvNotice>
    </div>
</template>
