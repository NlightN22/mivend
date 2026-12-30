<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvPanel } from '@mivend/ui-kit';
import type { ContractView } from '../../api/contracts';
import { formatDay } from './contractFormat';

const props = defineProps<{ contract: ContractView; canManage: boolean }>();
const emit = defineEmits<{ edit: [] }>();
const { t, te } = useI18n();

const label = (key: string): string => t(`contracts.legal.${key}`);
const rows = computed(() => {
    const c = props.contract;
    const channel = c.signingChannel;
    return [
        { key: 'signerName', value: c.signerName },
        { key: 'signerBasis', value: c.signerBasis },
        {
            key: 'signingChannel',
            value:
                channel && te(`contracts.legal.channels.${channel}`)
                    ? label(`channels.${channel}`)
                    : channel,
        },
        { key: 'signedOn', value: c.signedOn ? formatDay(c.signedOn) : null },
        { key: 'templateVersion', value: c.templateVersion },
        { key: 'vatRatePercent', value: c.vatRatePercent },
        { key: 'deliveryTerms', value: c.deliveryTerms },
        { key: 'noticeEmail', value: c.noticeEmail },
        { key: 'noticeEdoId', value: c.noticeEdoId },
        { key: 'terminatedOn', value: c.terminatedOn ? formatDay(c.terminatedOn) : null },
        { key: 'terminationReason', value: c.terminationReason },
    ];
});
</script>

<template>
    <MvPanel :title="label('title')">
        <template v-if="canManage" #header-actions>
            <MvButton variant="secondary" data-testid="contract-legal-edit" @click="emit('edit')">{{
                label('edit')
            }}</MvButton>
        </template>
        <dl class="legal">
            <div
                v-for="row in rows"
                :key="row.key"
                class="legal__row"
                :data-testid="`legal-${row.key}`"
            >
                <dt>{{ label(row.key) }}</dt>
                <dd>{{ row.value || '—' }}</dd>
            </div>
        </dl>
    </MvPanel>
</template>

<style scoped>
.legal {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 14px 28px;
    margin: 0;
}

.legal__row dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.legal__row dd {
    margin: 2px 0 0;
    font-size: 15px;
    overflow-wrap: anywhere;
}
</style>
