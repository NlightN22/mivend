<script setup lang="ts">
import { computed, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import type { RebateTransition } from '../../api/rebate';
import { useRebateTransition } from '../../composables/useRebateTransition';
import RebateOverlapRequest from '../partners/RebateOverlapRequest.vue';

const props = defineProps<{
    uuid: string;
    status: string;
    publishedToClient?: boolean;
    withPublish?: boolean;
    partnerUuid?: string;
}>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const { pending, busy, failure, overlap, confirm } = useRebateTransition(toRef(props, 'uuid'), () =>
    emit('changed'),
);

const askOverlap = ref(false);
const canAskOverlap = computed(() => overlap.value && !!props.partnerUuid);

const moves = computed<RebateTransition[]>(() => {
    if (props.status === 'draft') return ['submit'];
    if (props.status === 'active') return ['suspend', 'end'];
    if (props.status === 'suspended') return ['resume', 'end'];
    return [];
});
const canPublish = computed(
    () => !!props.withPublish && ['active', 'suspended', 'ended'].includes(props.status),
);
const publishMove = computed(() => (props.publishedToClient ? 'unpublish' : 'publish'));
</script>

<template>
    <div class="rebate-actions" data-testid="partner-rebate-actions">
        <template v-if="!pending">
            <MvButton
                v-for="move in moves"
                :key="move"
                :variant="move === 'submit' || move === 'resume' ? 'primary' : 'secondary'"
                native-type="button"
                @click="pending = move"
                >{{ t(`partners.rebate.actions.${move}`) }}</MvButton
            >
            <MvButton
                v-if="canPublish"
                variant="secondary"
                native-type="button"
                data-testid="rebate-publish"
                @click="pending = publishMove"
                >{{ t(`rebatePages.agreement.${publishMove}`) }}</MvButton
            >
        </template>
        <div v-else class="rebate-actions__confirm" data-testid="rebate-confirm">
            <MvNotice variant="info">{{
                pending === 'publish' || pending === 'unpublish'
                    ? t(`rebatePages.agreement.confirm.${pending}`)
                    : t(`partners.rebate.confirm.${pending}`)
            }}</MvNotice>
            <MvButton
                variant="secondary"
                native-type="button"
                :disabled="busy"
                @click="pending = null"
                >{{ t('partners.rebate.form.close') }}</MvButton
            >
            <MvButton native-type="button" :loading="busy" @click="confirm">{{
                t('partners.rebate.actions.confirm')
            }}</MvButton>
        </div>
        <MvNotice v-if="failure" variant="warning" data-testid="rebate-action-error">{{
            failure
        }}</MvNotice>
        <MvButton
            v-if="canAskOverlap && !askOverlap"
            variant="secondary"
            native-type="button"
            data-testid="rebate-overlap-open"
            @click="askOverlap = true"
            >{{ t('partners.rebate.overlap.open') }}</MvButton
        >
        <RebateOverlapRequest
            v-if="canAskOverlap && askOverlap && partnerUuid"
            :target="{ partnerUuid, kind: 'agreement', uuid }"
            @close="askOverlap = false"
            @sent="emit('changed')"
        />
    </div>
</template>

<style scoped>
.rebate-actions,
.rebate-actions__confirm {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.rebate-actions {
    margin: 12px 0;
}
</style>
