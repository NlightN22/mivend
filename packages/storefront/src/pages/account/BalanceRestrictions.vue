<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { RestrictionKey } from './balanceView';

defineProps<{ items: RestrictionKey[]; overdue: string; warningPercent: number }>();

const { t } = useI18n();
</script>

<template>
    <div class="bal-panel">
        <div class="bal-panel__title">{{ t('balance.restrictions.title') }}</div>
        <div class="bal-panel__sub">{{ t('balance.restrictions.sub') }}</div>
        <div class="bal-mini-list">
            <div v-for="key in items" :key="key">
                <div class="bal-mini-title" :class="`bal-mini-title--${key}`">
                    {{ t(`balance.restrictions.${key}Title`) }}
                </div>
                <div class="bal-mini-note">
                    {{
                        t(`balance.restrictions.${key}Note`, {
                            amount: overdue,
                            percent: warningPercent,
                        })
                    }}
                </div>
            </div>
        </div>
    </div>
</template>

<style scoped src="./BalancePanels.css"></style>
