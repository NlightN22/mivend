<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice, MvPanel } from '@mivend/ui-kit';
import type { EquipmentBlockView } from '../../api/contractEquipment';
import { formatDay, formatDecimal } from './contractFormat';

defineProps<{ blocks: EquipmentBlockView[] }>();
const { t } = useI18n();

const money = (minor: string | null, currency: string | null): string =>
    minor === null ? '—' : formatDecimal((Number(minor) / 100).toFixed(2), currency);
</script>

<template>
    <MvPanel v-if="blocks.length > 0" :title="t('contracts.equipment.title')">
        <p class="equipment__hint">{{ t('contracts.equipment.hint') }}</p>
        <section
            v-for="b in blocks"
            :key="b.contractId"
            class="equipment__block"
            :data-testid="`equipment-block-${b.contractId}`"
        >
            <h4>{{ t('contracts.equipment.contract', { number: b.contractNumber }) }}</h4>
            <MvNotice v-if="b.state !== 'OK'" variant="warning">{{
                t('contracts.equipment.unavailable')
            }}</MvNotice>
            <dl class="equipment__figures">
                <div>
                    <dt>{{ t('contracts.equipment.value') }}</dt>
                    <dd>{{ money(b.valueMinor, b.currency ?? null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.equipment.writeOffPercent') }}</dt>
                    <dd>{{ b.writeOffPercent }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.equipment.turnover') }}</dt>
                    <dd>{{ money(b.turnoverMinor ?? null, b.currency ?? null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.equipment.writtenOff') }}</dt>
                    <dd>{{ money(b.writtenOffMinor ?? null, b.currency ?? null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.equipment.remaining') }}</dt>
                    <dd>{{ money(b.remainingMinor ?? null, b.currency ?? null) }}</dd>
                </div>
                <div>
                    <dt>{{ t('contracts.equipment.termEnd') }}</dt>
                    <dd>{{ formatDay(b.validTo ?? null) }}</dd>
                </div>
                <div v-if="b.termEnded">
                    <dt>{{ t('contracts.equipment.shortfall') }}</dt>
                    <dd>
                        {{
                            b.shortfallMinor
                                ? money(b.shortfallMinor, b.currency ?? null)
                                : t('contracts.equipment.noShortfall')
                        }}
                    </dd>
                </div>
            </dl>
        </section>
    </MvPanel>
</template>

<style scoped>
.equipment__hint {
    margin: 0 0 12px;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.equipment__block + .equipment__block {
    margin-top: 16px;
}

.equipment__block h4 {
    margin: 0 0 8px;
    font-size: 14px;
}

.equipment__figures {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px 28px;
    margin: 0;
}

.equipment__figures dt {
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.equipment__figures dd {
    margin: 2px 0 0;
    font-size: 15px;
}
</style>
