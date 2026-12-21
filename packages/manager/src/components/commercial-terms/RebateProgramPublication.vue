<script setup lang="ts">
import { ref, watch } from 'vue';
import type { RebateProgram } from '../../api/rebateProgram';
import { publishProgram } from '../../api/rebateParties';
import RebatePublication from './RebatePublication.vue';

const props = defineProps<{ program: RebateProgram; canManage: boolean }>();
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
    </template>
</template>
