<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvButton, MvNotice } from '@mivend/ui-kit';
import { newRebateVersion, rebateErrorParts } from '../../api/rebate';

const props = defineProps<{ uuid: string }>();
const emit = defineEmits<{ created: [uuid: string] }>();
const { t } = useI18n();

const open = ref(false);
const from = ref('');
const busy = ref(false);
const failure = ref('');

async function create(): Promise<void> {
    busy.value = true;
    failure.value = '';
    try {
        emit('created', await newRebateVersion(props.uuid, from.value));
    } catch (error: unknown) {
        const issues = rebateErrorParts(error)?.issues ?? [];
        failure.value = t(
            issues.includes('NOTICE_PERIOD')
                ? 'rebatePages.version.tooSoon'
                : 'rebatePages.version.failed',
        );
    } finally {
        busy.value = false;
    }
}
</script>

<template>
    <div class="rebate-version" data-testid="rebate-new-version">
        <MvButton v-if="!open" variant="secondary" native-type="button" @click="open = true">{{
            t('rebatePages.version.open')
        }}</MvButton>
        <form v-else class="rebate-version__form" @submit.prevent="create">
            <MvNotice variant="info">{{ t('rebatePages.version.hint') }}</MvNotice>
            <label class="rebate-version__field">
                <span>{{ t('rebatePages.version.from') }}</span>
                <input v-model="from" type="date" required />
            </label>
            <MvButton variant="secondary" native-type="button" :disabled="busy" @click="open = false">{{
                t('partners.rebate.form.close')
            }}</MvButton>
            <MvButton native-type="submit" :loading="busy">{{
                t('rebatePages.version.create')
            }}</MvButton>
        </form>
        <MvNotice v-if="failure" variant="warning">{{ failure }}</MvNotice>
    </div>
</template>

<style scoped>
.rebate-version,
.rebate-version__form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
}

.rebate-version {
    margin: 12px 0;
}

.rebate-version__field {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 13px;
}
</style>
