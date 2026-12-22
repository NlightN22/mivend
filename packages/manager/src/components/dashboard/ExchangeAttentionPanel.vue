<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvBlockError, MvStatusBadge } from '@mivend/ui-kit';
import { fetchExchangeAttention, type ExchangeAttention } from '../../api/exchangeAttention';
import { ageUnits } from '../../api/exchangeHealthLabels';

const { t } = useI18n();
const attention = ref<ExchangeAttention | null>(null);
const failed = ref(false);

onMounted(async () => {
    try {
        attention.value = await fetchExchangeAttention(ageUnits());
    } catch (e) {
        console.warn('[dashboard] could not load the exchange attention:', e);
        failed.value = true;
    }
});
</script>

<template>
    <MvBlockError v-if="failed" :title="t('common.blockLoadFailed')" message="" />
    <div v-else-if="attention" class="exchange-attention" data-testid="exchange-attention">
        <p
            v-if="
                !attention.unsent.length && !attention.outbound.length && !attention.inbound.length
            "
            class="exchange-attention__ok"
        >
            {{ t('dashboardParts.exchangeAttention.healthy') }}
        </p>
        <template v-for="side in ['unsent', 'outbound', 'inbound'] as const" :key="side">
            <template v-if="attention[side].length">
                <h3 class="exchange-attention__side">
                    {{ t(`dashboardParts.exchangeAttention.${side}`) }}
                </h3>
                <ul class="exchange-attention__list">
                    <li v-for="item in attention[side]" :key="item.key" data-testid="attention-row">
                        <MvStatusBadge variant="danger">{{ item.count }}</MvStatusBadge>
                        <span class="exchange-attention__text">
                            {{
                                side === 'unsent'
                                    ? t(
                                          `dashboardParts.exchangeAttention.unsentLine.${item.name}`,
                                          {
                                              stuck: item.count,
                                              total: item.pending,
                                              age: item.age,
                                          },
                                      )
                                    : side === 'outbound'
                                      ? t('dashboardParts.exchangeAttention.outboundLine', {
                                            type: item.name,
                                            stuck: item.count,
                                            retries: item.retries,
                                            age: item.age,
                                        })
                                      : t('dashboardParts.exchangeAttention.inboundLine', {
                                            stream: item.name,
                                            failed: item.count,
                                            pending: item.pending,
                                            age: item.age,
                                        })
                            }}
                            <span v-if="item.error" class="exchange-attention__error">{{
                                item.error
                            }}</span>
                        </span>
                    </li>
                </ul>
            </template>
        </template>
        <RouterLink to="/settings/integration-health">{{
            t('dashboardParts.exchangeAttention.open')
        }}</RouterLink>
    </div>
</template>

<style scoped>
.exchange-attention {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.exchange-attention__ok {
    margin: 0;
    color: var(--el-text-color-secondary);
}

.exchange-attention__side {
    margin: 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.exchange-attention__list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.exchange-attention__list li {
    display: flex;
    align-items: flex-start;
    gap: 8px;
}

.exchange-attention__text {
    min-width: 0;
    overflow-wrap: anywhere;
}

.exchange-attention__error {
    display: block;
    color: var(--el-text-color-secondary);
    font-size: 13px;
}
</style>
