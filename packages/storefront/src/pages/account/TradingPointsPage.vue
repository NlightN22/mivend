<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { IconMapPin } from '@tabler/icons-vue';
import { MvNotice } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import AccountSidebar from './AccountSidebar.vue';
import TradingPointCard from './TradingPointCard.vue';
import TradingPointAddForm from './TradingPointAddForm.vue';
import TradingPointRemovedList from './TradingPointRemovedList.vue';
import { safeRedirect } from '../../utils/safeRedirect';
import { useTradingPoints } from './useTradingPoints';

const authStore = useAuthStore();
const preferredId = computed(
    () => authStore.customer?.customFields?.preferredTradingPointId ?? null,
);

const {
    visiblePoints,
    siblingPoint,
    hiddenPoints,
    showHidden,
    loading,
    addOpen,
    addSaving,
    addForm,
    loadPoints,
    handleSave,
    handleRemove,
    handleRestore,
    restoreError,
    handleSetCurrent,
    openAdd,
    submitAdd,
} = useTradingPoints();

const route = useRoute();
const router = useRouter();
const returnTo = computed(() => safeRedirect(route.query.redirect));

async function onSubmitAdd(): Promise<void> {
    const before = visiblePoints.value.length;
    await submitAdd();
    if (returnTo.value && visiblePoints.value.length > before) await router.push(returnTo.value);
}

onMounted(loadPoints);
</script>

<template>
    <div class="tp-page">
        <AccountSidebar />

        <section class="tp-content">
            <div class="tp-head">
                <div>
                    <h1 class="tp-title">
                        {{ $t('tradingPoints.title') }}<GlossaryHint term="tradingPoints" />
                    </h1>
                    <p class="tp-subtitle">
                        {{ $t('tradingPoints.subtitle') }}
                    </p>
                </div>
                <div class="tp-head-actions">
                    <button
                        v-if="hiddenPoints.length"
                        class="tp-btn tp-btn--ghost"
                        @click="showHidden = !showHidden"
                    >
                        {{
                            showHidden
                                ? $t('tradingPoints.hideRemoved')
                                : $t('tradingPoints.removedCount', { n: hiddenPoints.length })
                        }}
                    </button>
                    <button class="tp-btn tp-btn--primary" @click="openAdd">
                        {{ $t('tradingPoints.add') }}
                    </button>
                </div>
            </div>

            <TradingPointAddForm
                v-if="addOpen"
                v-model="addForm"
                :saving="addSaving"
                :sibling="siblingPoint"
                @submit="onSubmitAdd"
                @cancel="addOpen = false"
            />

            <div v-if="!loading && !visiblePoints.length && !addOpen" class="tp-empty">
                <IconMapPin :size="28" stroke-width="1.6" aria-hidden="true" />
                <div>{{ $t('tradingPoints.empty') }}</div>
            </div>

            <div class="tp-list">
                <TradingPointCard
                    v-for="pt in visiblePoints"
                    :key="pt.id"
                    :point="pt"
                    :is-current="pt.id === preferredId"
                    :sibling="siblingPoint"
                    @save="handleSave"
                    @remove="handleRemove"
                    @set-current="handleSetCurrent"
                />
            </div>

            <MvNotice v-if="restoreError" variant="warning">{{ $t(restoreError) }}</MvNotice>
            <TradingPointRemovedList
                v-if="showHidden && hiddenPoints.length"
                :points="hiddenPoints"
                @restore="handleRestore"
            />
        </section>
    </div>
</template>

<style scoped>
.tp-page {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 24px;
    align-items: start;
    max-width: 1440px;
    margin: 0 auto;
    padding: 24px 28px 56px;
}

.tp-content {
    min-width: 0;
}

.tp-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 24px;
}

.tp-title {
    margin: 0 0 6px;
    font-size: clamp(34px, 3.6vw, 50px);
    line-height: 0.98;
    letter-spacing: -0.055em;
}

.tp-subtitle {
    color: var(--app-nav-label);
    font-size: 14px;
    margin: 0;
}
.tp-head-actions {
    display: flex;
    gap: 8px;
    flex-shrink: 0;
}

.tp-btn {
    border: 0;
    border-radius: 12px;
    padding: 0 16px;
    min-height: 40px;
    font: inherit;
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    transition: 0.14s ease;
}
.tp-btn--primary {
    background: var(--app-brand-fill);
    color: var(--app-on-accent);
}
.tp-btn--ghost {
    background: var(--app-fill-soft);
    color: var(--app-text-deep);
    border: 1px solid var(--app-nav-border-strong);
}
.tp-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
}

.tp-empty {
    text-align: center;
    padding: 64px 24px;
    color: var(--app-nav-label);
    font-size: 15px;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
}

.tp-empty span {
    font-size: 40px;
}

.tp-list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
    margin-bottom: 20px;
}

@media (max-width: 960px) {
    .tp-page {
        grid-template-columns: minmax(0, 1fr);
        padding-left: 16px;
        padding-right: 16px;
    }
}

@media (max-width: 640px) {
    .tp-head {
        flex-direction: column;
    }
}
</style>
