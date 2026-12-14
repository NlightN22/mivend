<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvFilterChips, type FilterChip } from '@mivend/ui-kit';
import { OWNERSHIPS, toOwnership, type Ownership } from '../../api/ownership';

defineProps<{ modelValue: Ownership }>();
const emit = defineEmits<{ 'update:modelValue': [value: Ownership] }>();
const { t } = useI18n();

const chips = computed<FilterChip[]>(() =>
    OWNERSHIPS.map(key => ({ key, label: t(`commercialTerms.ownership.${key}`) })),
);
</script>

<template>
    <div
        class="ownership-switch"
        role="group"
        :aria-label="t('commercialTerms.ownership.label')"
        data-testid="ownership-switch"
    >
        <MvFilterChips
            :chips="chips"
            :active="modelValue"
            @select="emit('update:modelValue', toOwnership($event))"
        />
    </div>
</template>

<style scoped>
.ownership-switch {
    margin: 0 0 10px;
}
</style>
