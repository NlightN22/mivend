<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RebateProgram } from '../../api/rebateProgram';
import { publishProgram } from '../../api/rebateParties';
import RebatePublication from './RebatePublication.vue';

const props = defineProps<{ program: RebateProgram; canManage: boolean }>();
const { t } = useI18n();
const published = ref(props.program.publishedToClient);
watch(
    () => props.program.publishedToClient,
    value => (published.value = value),
);
const save = (value: boolean): Promise<boolean> => publishProgram(props.program.uuid, value);
</script>

<template>
    <template v-if="['active', 'suspended', 'ended'].includes(program.status)">
        <RebatePublication
            :published="published"
            :can-change="canManage"
            :save="save"
            @changed="published = $event"
        />
        <p class="program-publication__note">{{ t('rebateParties.publication.notShownYet') }}</p>
    </template>
</template>

<style scoped>
.program-publication__note {
    margin: 4px 0 12px;
    font-size: 13px;
    color: var(--app-text-grey);
}
</style>
