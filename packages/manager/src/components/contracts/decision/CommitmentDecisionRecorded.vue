<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { formatDate } from '../../../i18n/format';
import type { CommitmentView } from '../../../api/contractCommitments';

const props = defineProps<{ commitment: CommitmentView }>();
const { t } = useI18n();

const fact = computed(() => props.commitment.fulfilment ?? null);
</script>

<template>
    <MvNotice v-if="fact?.decisionResolution" variant="success" data-testid="decision-recorded">
        <strong>{{ t('commitmentDecision.recorded.title') }}</strong>
        {{
            t('commitmentDecision.recorded.text', {
                resolution: t(`commitmentDecision.form.resolutions.${fact.decisionResolution}`),
                date: fact.decidedAt ? formatDate(new Date(String(fact.decidedAt))) : '—',
            })
        }}
        <template v-if="fact.decisionReason">
            {{ t('commitmentDecision.recorded.reason', { reason: fact.decisionReason }) }}
        </template>
    </MvNotice>
</template>
