<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { TerritoryFillPreview } from '../../api/territoryFill';

defineProps<{ conflicts: TerritoryFillPreview['conflicts']; total: number }>();
const { t } = useI18n();
</script>

<template>
    <MvNotice variant="warning">
        {{ t('territories.fill.skippedTitle', { shown: conflicts.length, total }) }}
        <ul class="territory-fill-skipped">
            <li v-for="item in conflicts" :key="item.id">
                <strong>{{ item.name }}</strong
                >:
                {{
                    t('territories.fill.skippedReason', {
                        n: item.products,
                        territory: item.otherTerritoryName,
                    })
                }}
                <template v-if="item.otherTerritories > 1">
                    {{ t('territories.fill.skippedMore', { n: item.otherTerritories - 1 }) }}
                </template>
            </li>
        </ul>
    </MvNotice>
</template>

<style scoped>
.territory-fill-skipped {
    margin: 8px 0 0;
    padding-left: 16px;
    max-height: 200px;
    overflow-y: auto;
    overflow-wrap: anywhere;
}
</style>
