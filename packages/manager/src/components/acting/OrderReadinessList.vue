<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import type { UseOrderReadiness } from '../../composables/useOrderReadiness';

const props = defineProps<{ readiness: UseOrderReadiness }>();
const { t, te } = useI18n();

const label = (code: string): string =>
    te(`orderReadiness.codes.${code}`)
        ? t(`orderReadiness.codes.${code}`)
        : t('orderReadiness.unknown', { code });

const summary = computed(() => {
    if (props.readiness.errors.value.length) return 'notReady';
    return props.readiness.warnings.value.length ? 'readyWithWarnings' : 'ready';
});
const variant = computed(() =>
    props.readiness.errors.value.length
        ? 'error'
        : props.readiness.warnings.value.length
          ? 'warning'
          : 'success',
);
</script>

<template>
    <section
        class="order-readiness"
        data-testid="order-readiness"
        :aria-busy="readiness.loading.value"
    >
        <p
            v-if="readiness.loading.value && !readiness.checked.value"
            class="order-readiness__muted"
        >
            {{ t('orderReadiness.checking') }}
        </p>
        <MvNotice v-else-if="readiness.failed.value" variant="warning">{{
            t('orderReadiness.checkFailed')
        }}</MvNotice>
        <template v-else-if="readiness.checked.value">
            <MvNotice :variant="variant" data-testid="order-readiness-summary">{{
                t(`orderReadiness.${summary}`)
            }}</MvNotice>
            <template v-for="group in ['errors', 'warnings'] as const" :key="group">
                <div v-if="readiness[group].value.length" class="order-readiness__group">
                    <h4 class="order-readiness__title">{{ t(`orderReadiness.${group}`) }}</h4>
                    <ul class="order-readiness__list" :data-testid="`order-readiness-${group}`">
                        <li v-for="item in readiness[group].value" :key="item.code + item.subject">
                            {{ label(item.code) }}
                        </li>
                    </ul>
                </div>
            </template>
        </template>
    </section>
</template>

<style scoped>
.order-readiness {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
}

.order-readiness__muted {
    margin: 0;
    color: var(--app-text-grey);
    font-size: 13px;
}

.order-readiness__title {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 600;
}

.order-readiness__list {
    margin: 0;
    padding-left: 20px;
    font-size: 14px;
    overflow-wrap: anywhere;
}
</style>
