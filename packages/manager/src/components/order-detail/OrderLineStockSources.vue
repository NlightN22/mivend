<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { OrderLineAvailability } from '../../api/orderLineEdit';
import type { ProblemTone } from '../../utils/problemTone';

const { t } = useI18n();
defineProps<{ availability: OrderLineAvailability; tone: ProblemTone }>();
</script>

<template>
    <div class="sources" :class="`sources--${tone}`">
        <p class="sources__head">
            {{
                t('orderLines.line.neededFits', {
                    needed: availability.needed,
                    fitting: availability.fitting,
                })
            }}
        </p>
        <p v-if="availability.limitedBy" class="sources__limit">
            {{
                availability.limitedBy === 'organization'
                    ? t('orderLines.line.limitedByOrganization')
                    : t('orderLines.line.limitedByWarehouse')
            }}
        </p>
        <ul v-if="availability.warehouses.length" class="sources__list">
            <li class="sources__title">{{ t('orderLines.line.warehousesFree') }}</li>
            <li v-for="w in availability.warehouses" :key="w.warehouseErpId">
                <span>{{ w.name ?? w.warehouseErpId }}</span>
                <span :class="{ sources__bad: w.free < availability.needed }">
                    {{ w.free }} / {{ availability.needed }}
                </span>
            </li>
        </ul>
        <ul v-if="availability.organizations.length" class="sources__list">
            <li class="sources__title">{{ t('orderLines.line.organizationsStock') }}</li>
            <li
                v-for="o in availability.organizations"
                :key="o.id"
                :class="{ sources__sell: o.selling }"
            >
                <span
                    >{{ o.name ?? o.id
                    }}<em v-if="o.selling"> · {{ t('orderLines.line.sellsThisLine') }}</em></span
                >
                <span :class="{ sources__bad: o.selling && o.stock < availability.needed }">
                    {{ o.stock }}<template v-if="o.selling"> / {{ availability.needed }}</template>
                </span>
            </li>
        </ul>
    </div>
</template>

<style scoped>
.sources__head {
    margin: 0 0 4px;
    font-weight: 700;
}

.sources--danger {
    --sources-tone: var(--app-danger-fg);
}

.sources--orange {
    --sources-tone: var(--app-orange-fg);
}

.sources--warning {
    --sources-tone: var(--app-warn-fg);
}

.sources__limit {
    margin: 0 0 4px;
    color: var(--sources-tone);
}

.sources__list {
    list-style: none;
    margin: 6px 0 0;
    padding: 0;
}

.sources__list li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 0;
    border-top: 1px solid var(--el-border-color-lighter);
}

.sources__title {
    font-size: 11px;
    text-transform: uppercase;
    color: var(--el-text-color-secondary);
}

.sources__sell {
    font-weight: 700;
}

.sources__sell em {
    font-style: normal;
    font-weight: 400;
}

.sources__bad {
    color: var(--sources-tone);
    font-weight: 700;
}
</style>
