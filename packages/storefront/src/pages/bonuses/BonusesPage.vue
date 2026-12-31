<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { onMounted } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvErrorState } from '@mivend/ui-kit';
import AccountSidebar from '../account/AccountSidebar.vue';
import BonusAgreementCard from './BonusAgreementCard.vue';
import OpenPrograms from './OpenPrograms.vue';
import ProgramProgressBlock from './ProgramProgressBlock.vue';
import { useBonuses } from './useBonuses';
import { useOpenPrograms } from './useOpenPrograms';
import { useProgramProgress } from './useProgramProgress';

const { t } = useI18n();
const { cards, loading, failed, load } = useBonuses();

const bonus = useProgramProgress();
const joinable = useOpenPrograms();

async function applyOpen(program: { uuid: string }, comment: string): Promise<void> {
    if (await bonus.apply(program, comment)) await joinable.load();
}

onMounted(() => {
    load();
    bonus.load();
    joinable.load();
});
</script>

<template>
    <div class="bon-page">
        <AccountSidebar />

        <section class="bon-content">
            <h1 class="bon-title">{{ t('bonuses.title') }}<GlossaryHint term="bonuses" /></h1>
            <p class="bon-subtitle">{{ t('bonuses.subtitle') }}</p>

            <ProgramProgressBlock
                detailed
                :programs="bonus.programs.value"
                :failed="bonus.failed.value"
                :accepting="bonus.accepting.value"
                :accept-error="bonus.acceptError.value"
                :accepted-at="bonus.acceptedAt.value"
                @retry="bonus.load"
                :applying="bonus.applying.value"
                :apply-error="bonus.applyError.value"
                @accept="bonus.accept"
                @apply="bonus.apply"
            />

            <div v-if="loading || bonus.loading.value" class="bon-muted">
                {{ t('common.loading') }}
            </div>
            <MvErrorState
                v-else-if="failed"
                :title="t('bonuses.loadError')"
                :retry-label="t('common.retry')"
                @retry="load"
            />
            <div
                v-else-if="
                    !cards.length && !bonus.programs.value.length && !joinable.open.value.length
                "
                class="bon-empty"
            >
                <strong>{{ t('bonuses.empty.title') }}</strong>
                <p class="bon-muted">{{ t('bonuses.empty.text') }}</p>
            </div>
            <div v-else-if="cards.length" class="bon-list">
                <BonusAgreementCard v-for="c in cards" :key="c.agreement.uuid" :card="c" />
            </div>
            <MvErrorState
                v-if="joinable.failed.value"
                :title="t('bonuses.programs.loadError')"
                :retry-label="t('common.retry')"
                @retry="joinable.load"
            />
            <OpenPrograms
                v-else
                :programs="joinable.open.value"
                :applying="bonus.applying.value"
                :apply-error="bonus.applyError.value"
                @apply="applyOpen"
            />
        </section>
    </div>
</template>

<style src="./BonusesPage.css"></style>
