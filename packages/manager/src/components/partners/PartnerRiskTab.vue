<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate } from '../../i18n/format';
import { MvButton, MvDateTimeCell, MvNotice, MvPanel, MvStatusBadge } from '@mivend/ui-kit';
import {
    blockLevelKey,
    riskEventKey,
    riskLevelKey,
    riskSourceKey,
    riskVariant,
    type RiskDialogMode,
    type RiskLevel,
} from '../../api/partnerRisk';
import { usePartnerRisk } from '../../composables/usePartnerRisk';
import { useAuthStore } from '../../stores/auth';
import PartnerRiskDialog from './PartnerRiskDialog.vue';

const props = defineProps<{ partnerId: string }>();
const { t } = useI18n();
const auth = useAuthStore();
const state = usePartnerRisk(toRef(props, 'partnerId'));
const dialog = ref<{ mode: RiskDialogMode; blockId?: string } | null>(null);

const level = computed(() => (state.risk.value?.effectiveLevel ?? 'low') as RiskLevel);
const calculated = computed(() => (state.risk.value?.calculatedLevel ?? 'low') as RiskLevel);
const expert = computed(() => state.risk.value?.expertLevel as RiskLevel | null | undefined);
const canRisk = computed(() => auth.hasPermission('ManagePartnerRisk'));
const canSet = computed(() => auth.hasPermission('SetPartnerBlock'));
const canRemove = computed(() => auth.hasPermission('RemovePartnerBlock'));
const activeBlocks = computed(() => state.blocks.value?.items.filter(b => b.active) ?? []);
// A person may lower down to the calculated level, never below it.
const floor = computed<RiskLevel>(() => calculated.value);

const raiseReason = computed(() => {
    if (!canRisk.value) return t('partners.risk.why.noRight');
    return level.value === 'high' ? t('partners.risk.why.alreadyHigh') : '';
});
const lowerReason = computed(() => {
    if (!canRisk.value) return t('partners.risk.why.noRight');
    if (state.risk.value?.expertSetBy === 'security' && !auth.hasPermission('PartnerSecurityLevel'))
        return t('partners.risk.why.securityRaise');
    return level.value === floor.value ? t('partners.risk.why.atFloor') : '';
});
const reasons = computed(() =>
    [...new Set([raiseReason.value, lowerReason.value].filter(Boolean))].join(' '),
);
const setReason = computed(() => {
    if (!canSet.value) return t('partners.risk.why.noRight');
    return state.blocks.value?.mySetLevel ? '' : t('partners.risk.why.notInChain');
});
const removeReason = (row: { canRemove: boolean }): string => {
    if (!canRemove.value) return t('partners.risk.why.noRight');
    return row.canRemove ? '' : t('partners.risk.why.higherLevel');
};

async function saved(): Promise<void> {
    dialog.value = null;
    await state.reload();
}
</script>

<template>
    <div class="risk" data-testid="partner-risk">
        <MvNotice v-if="state.failed.value" variant="warning">{{
            t('partners.risk.loadFailed')
        }}</MvNotice>
        <MvPanel :title="t('partners.risk.title')">
            <div class="risk__levels">
                <div>
                    <span class="risk__caption">{{ t('partners.risk.effective') }}</span>
                    <MvStatusBadge :variant="riskVariant(level)">{{
                        t(riskLevelKey(level))
                    }}</MvStatusBadge>
                </div>
                <div>
                    <span class="risk__caption">{{ t('partners.risk.calculated') }}</span>
                    <MvStatusBadge :variant="riskVariant(calculated)">{{
                        t(riskLevelKey(calculated))
                    }}</MvStatusBadge>
                </div>
                <div v-if="expert">
                    <span class="risk__caption">{{ t('partners.risk.expert') }}</span>
                    <MvStatusBadge :variant="riskVariant(expert)">{{
                        t(riskLevelKey(expert))
                    }}</MvStatusBadge>
                    <span class="risk__until">{{
                        t('partners.risk.until', {
                            date: formatDate(state.risk.value?.expertUntil ?? ''),
                        })
                    }}</span>
                </div>
            </div>
            <p class="risk__hint">{{ t('partners.risk.hint') }}</p>
            <div class="risk__actions">
                <MvButton
                    size="sm"
                    native-type="button"
                    :disabled="!!raiseReason"
                    :title="raiseReason"
                    @click="dialog = { mode: 'raise' }"
                    >{{ t('partners.risk.raise') }}</MvButton
                >
                <MvButton
                    size="sm"
                    variant="secondary"
                    native-type="button"
                    :disabled="!!lowerReason"
                    :title="lowerReason"
                    @click="dialog = { mode: 'lower' }"
                    >{{ t('partners.risk.lower') }}</MvButton
                >
                <span v-if="reasons" class="risk__hint">{{ reasons }}</span>
            </div>
            <ol v-if="state.risk.value?.events.length" class="risk__list">
                <li v-for="event in state.risk.value.events" :key="event.id">
                    <MvDateTimeCell :value="event.createdAt" />
                    · <strong>{{ t(riskEventKey(event.kind)) }}</strong> ·
                    {{ t(riskLevelKey(event.fromLevel)) }} → {{ t(riskLevelKey(event.toLevel)) }}
                    <span v-if="event.until">
                        · {{ t('partners.risk.until', { date: formatDate(event.until) }) }}</span
                    >
                    · {{ t(riskSourceKey(event.source)) }}
                    <span v-if="event.actorName"> · {{ event.actorName }}</span>
                    <span v-if="event.reason"> · {{ event.reason }}</span>
                </li>
            </ol>
            <p v-else class="risk__hint">{{ t('partners.risk.noEvents') }}</p>
        </MvPanel>
        <MvPanel :title="t('partners.risk.blocks.title')">
            <MvNotice v-if="activeBlocks.length" variant="warning">{{
                t('partners.risk.blocks.active', { count: activeBlocks.length })
            }}</MvNotice>
            <p v-else class="risk__hint">{{ t('partners.risk.blocks.none') }}</p>
            <p class="risk__hint">{{ t('partners.risk.blocks.hint') }}</p>
            <div class="risk__actions">
                <MvButton
                    size="sm"
                    native-type="button"
                    :disabled="!!setReason"
                    :title="setReason"
                    @click="dialog = { mode: 'setBlock' }"
                    >{{ t('partners.risk.blocks.set') }}</MvButton
                >
                <span v-if="setReason" class="risk__hint">{{ setReason }}</span>
            </div>
            <ul class="risk__list">
                <li
                    v-for="row in state.blocks.value?.items ?? []"
                    :key="row.id"
                    class="risk__block"
                >
                    <strong>{{ row.number }}</strong>
                    · {{ t(blockLevelKey(row.level)) }} · {{ row.setByName || '—' }}
                    <MvDateTimeCell :value="row.setAt" /> · {{ row.reason }}
                    <template v-if="!row.active">
                        ·
                        {{
                            t('partners.risk.blocks.removedBy', { name: row.removedByName || '—' })
                        }}
                        <span v-if="row.removedByLevel"
                            >({{ t(blockLevelKey(row.removedByLevel)) }})</span
                        >
                        <MvDateTimeCell :value="row.removedAt" />
                        · {{ row.removalReason }}
                    </template>
                    <template v-else>
                        <MvButton
                            size="sm"
                            variant="secondary"
                            native-type="button"
                            :disabled="!!removeReason(row)"
                            :title="removeReason(row)"
                            @click="dialog = { mode: 'removeBlock', blockId: String(row.id) }"
                            >{{ t('partners.risk.blocks.remove') }}</MvButton
                        >
                        <span v-if="removeReason(row)" class="risk__hint">{{
                            removeReason(row)
                        }}</span>
                    </template>
                </li>
            </ul>
        </MvPanel>
        <PartnerRiskDialog
            v-if="dialog"
            :mode="dialog.mode"
            :partner-id="partnerId"
            :block-id="dialog.blockId"
            :current="level"
            :floor="floor"
            @close="dialog = null"
            @saved="saved"
        />
    </div>
</template>

<style scoped>
.risk {
    display: flex;
    flex-direction: column;
    gap: 16px;
}

.risk__levels {
    display: flex;
    flex-wrap: wrap;
    gap: 24px;
}

.risk__caption {
    display: block;
    margin-bottom: 4px;
    font-size: 12px;
    color: var(--app-text-body3);
}

.risk__until,
.risk__hint {
    font-size: 12px;
    color: var(--app-text-body3);
}

.risk__actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin: 12px 0;
}

.risk__list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 0;
    padding-left: 18px;
}

.risk__block {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
}
</style>
