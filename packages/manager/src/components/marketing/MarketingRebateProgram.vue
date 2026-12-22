<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice, MvSelect, MvStatusBadge, formatDocumentNumber } from '@mivend/ui-kit';
import { setMarketingRebateProgram, type MarketingActivityDetail } from '../../api/marketing';
import { fetchRebatePrograms } from '../../api/rebateProgram';
import { formatDate } from '../../i18n/format';
import { useAuthStore } from '../../stores/auth';

const props = defineProps<{ activity: MarketingActivityDetail }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const auth = useAuthStore();
const canManageActivity = computed(() => auth.hasPermission('ManageMarketingActivity'));
const canManageProgram = computed(() => auth.hasPermission('ManageRebateProgram'));
const editable = computed(() => canManageActivity.value && canManageProgram.value);
const missingRight = computed(() =>
    canManageActivity.value
        ? t('marketing.rebate.needsProgramRight')
        : t('marketing.rebate.needsActivityRight'),
);
const options = ref<{ value: string; label: string }[]>([]);
const picked = ref('');
const busy = ref(false);
const failed = ref(false);

onMounted(async () => {
    if (!canManageProgram.value) return;
    try {
        options.value = (await fetchRebatePrograms())
            .filter(p => p.status !== 'ended')
            .map(p => ({ value: p.uuid, label: formatDocumentNumber(p.number) }));
    } catch (e) {
        console.warn('[marketing] could not read the rebate programs:', e);
    }
});

async function change(programUuid: string | null): Promise<void> {
    busy.value = true;
    failed.value = false;
    try {
        await setMarketingRebateProgram(props.activity.id, programUuid);
        picked.value = '';
        emit('changed');
    } catch (e) {
        console.error('[MarketingRebateProgram]', e);
        failed.value = true;
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <dt>{{ t('marketing.rebate.title') }}</dt>
    <dd data-testid="marketing-rebate-program">
        <template v-if="activity.rebateProgram">
            <RouterLink :to="`/commercial-terms/rebate-programs/${activity.rebateProgram.uuid}`">{{
                formatDocumentNumber(activity.rebateProgram.number)
            }}</RouterLink>
            <MvStatusBadge>{{
                t(`partners.rebate.status.${activity.rebateProgram.status}`)
            }}</MvStatusBadge>
            {{ formatDate(activity.rebateProgram.periodFrom) }} –
            {{ formatDate(activity.rebateProgram.periodTo) }}
            <MvButton
                size="sm"
                variant="ghost"
                :disabled="!editable"
                :loading="busy"
                @click="change(null)"
            >
                {{ t('marketing.rebate.unlink') }}
            </MvButton>
        </template>
        <template v-else>
            <span>{{ t('marketing.rebate.none') }}</span>
            <span v-if="activity.status === 'stopped'">{{ t('marketing.rebate.stopped') }}</span>
            <template v-else>
                <MvSelect
                    :disabled="!editable || options.length === 0"
                    :model-value="picked"
                    :options="[{ value: '', label: t('marketing.rebate.pick') }, ...options]"
                    @update:model-value="picked = $event"
                />
                <MvButton
                    size="sm"
                    :disabled="!editable || !picked"
                    :loading="busy"
                    @click="change(picked)"
                >
                    {{ t('marketing.rebate.link') }}
                </MvButton>
                <small
                    v-if="editable && options.length === 0"
                    data-testid="marketing-rebate-empty"
                    >{{ t('marketing.rebate.noPrograms') }}</small
                >
            </template>
        </template>
        <small v-if="!editable" data-testid="marketing-rebate-right">{{ missingRight }}</small>
        <MvNotice v-if="failed" variant="error">{{ t('marketing.rebate.failed') }}</MvNotice>
    </dd>
</template>
