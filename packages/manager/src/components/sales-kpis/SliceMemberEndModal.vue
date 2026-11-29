<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvFormField, MvInput, MvModal } from '@mivend/ui-kit';
import { currentMonth, formatMonth } from '../../utils/salesMonths';
import { endMonthError } from '../../utils/sliceMembers';
import type { SliceMember } from '../../api/salesSlices';

const props = defineProps<{ member: SliceMember; saving: boolean }>();
const emit = defineEmits<{ close: []; confirm: [month: string] }>();

const { t } = useI18n();
const month = ref(currentMonth());
const attempted = ref(false);
const error = computed(() => endMonthError(props.member, month.value));

function confirm(): void {
    attempted.value = true;
    if (!error.value) emit('confirm', month.value);
}
</script>

<template>
    <MvModal
        :title="t('salesKpis.members.end.title', { name: member.subjectName ?? member.subjectId })"
        @close="emit('close')"
    >
        <form class="member-end" novalidate @submit.prevent="confirm">
            <p class="member-end__from">
                {{ t('salesKpis.members.end.from', { month: formatMonth(member.validFrom) }) }}
            </p>
            <MvFormField
                :label="t('salesKpis.members.end.month')"
                required
                :error="attempted && error ? t(`salesKpis.members.end.errors.${error}`) : undefined"
            >
                <MvInput v-model="month" type="month" :error="attempted && !!error" />
            </MvFormField>
            <p class="member-end__hint">{{ t('salesKpis.members.end.hint') }}</p>
            <div class="member-end__actions">
                <MvButton variant="secondary" native-type="button" @click="emit('close')">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton native-type="submit" :loading="saving">{{
                    t('salesKpis.members.end.submit')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.member-end {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
}
.member-end__from,
.member-end__hint {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
.member-end__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
