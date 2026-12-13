<script setup lang="ts">
import { ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvDateTimeCell, MvPanel } from '@mivend/ui-kit';
import { lifecycleReasonKey } from '../../api/partnerLifecycle';
import { usePartnerLifecycle } from '../../composables/usePartnerLifecycle';
import PartnerLifecycleBadge from './PartnerLifecycleBadge.vue';
import PartnerLifecycleRecordDialog from './PartnerLifecycleRecordDialog.vue';

const props = defineProps<{ partnerId: string; canRecord: boolean }>();
const { t } = useI18n();
const history = usePartnerLifecycle(toRef(props, 'partnerId'));
const recording = ref<string | null>(null);

async function saved(): Promise<void> {
    recording.value = null;
    await history.reload();
}
</script>

<template>
    <MvPanel :title="t('partners.lifecycle.title')" data-testid="partner-lifecycle">
        <p class="lifecycle__hint">{{ t('partners.lifecycle.hint') }}</p>
        <p v-if="history.failed.value" class="lifecycle__hint">
            {{ t('partners.lifecycle.loadFailed') }}
        </p>
        <p v-else-if="!history.loading.value && !history.transitions.value.length">
            {{ t('partners.lifecycle.empty') }}
        </p>
        <ol v-else class="lifecycle__list">
            <li v-for="item in history.transitions.value" :key="item.id" class="lifecycle__item">
                <div class="lifecycle__row">
                    <span class="lifecycle__date">{{ item.transitionDate }}</span>
                    <PartnerLifecycleBadge v-if="item.fromState" :state="item.fromState" />
                    <span v-if="item.fromState" aria-hidden="true">→</span>
                    <PartnerLifecycleBadge :state="item.toState" />
                    <span class="lifecycle__method">{{
                        t('partners.lifecycle.method', { version: item.methodVersion })
                    }}</span>
                    <MvButton
                        v-if="canRecord"
                        size="sm"
                        variant="secondary"
                        native-type="button"
                        @click="recording = String(item.id)"
                        >{{ t('partners.lifecycle.record') }}</MvButton
                    >
                </div>
                <ul v-if="item.records.length" class="lifecycle__records">
                    <li v-for="record in item.records" :key="record.id">
                        <strong>{{ t(lifecycleReasonKey(record.reasonCode)) }}</strong>
                        <span v-if="record.actionText"> · {{ record.actionText }}</span>
                        <span v-if="record.comment"> · {{ record.comment }}</span>
                        <span v-if="record.followUpOn">
                            ·
                            {{
                                t('partners.lifecycle.followUpOn', { date: record.followUpOn })
                            }}</span
                        >
                        <span v-if="record.followUpOutcome">
                            ·
                            {{ t(`partners.lifecycle.outcomes.${record.followUpOutcome}`) }}</span
                        >
                        <span class="lifecycle__method">
                            · {{ record.authorName || '—' }}
                            <MvDateTimeCell :value="record.createdAt" />
                        </span>
                    </li>
                </ul>
            </li>
        </ol>
        <p
            v-if="history.totalItems.value > history.transitions.value.length"
            class="lifecycle__hint"
        >
            {{
                t('partners.lifecycle.more', {
                    shown: history.transitions.value.length,
                    total: history.totalItems.value,
                })
            }}
        </p>
        <PartnerLifecycleRecordDialog
            v-if="recording"
            :transition-id="recording"
            :reasons="history.reasons.value"
            @close="recording = null"
            @saved="saved"
        />
    </MvPanel>
</template>

<style scoped>
.lifecycle__hint,
.lifecycle__method {
    color: var(--app-text-grey);
    font-size: 13px;
}

.lifecycle__list,
.lifecycle__records {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
}

.lifecycle__records {
    margin-top: 6px;
    gap: 4px;
    font-size: 13px;
}

.lifecycle__row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
}
</style>
