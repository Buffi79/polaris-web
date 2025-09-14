<template>
    <div class="p-4 flex flex-col gap-4">
        <SectionTitle label="Sonos Integration" />
        <div class="flex flex-col gap-2">
            <label for="sonos-api-url" class="font-medium text-ls-900 dark:text-ds-50">sonos-node-http-api URL</label>
            <InputText id="sonos-api-url" v-model="httpApiUrl" @update:modelValue="dirty = true" />
            <p class="text-sm text-ls-500 dark:text-ds-400">The URL of your self-hosted sonos-node-http-api instance.</p>
        </div>
        <div class="flex flex-col gap-2">
            <label for="mp3-server-url" class="font-medium text-ls-900 dark:text-ds-50">MP3 Server URL</label>
            <InputText id="mp3-server-url" v-model="mp3ServerUrl" @update:modelValue="dirty = true" />
            <p class="text-sm text-ls-500 dark:text-ds-400">The URL that Sonos speakers will use to fetch music from Polaris. This must be reachable by your Sonos speakers.</p>
        </div>
        <div>
            <Button @click="save" :disabled="!dirty" label="Save" />
        </div>
    </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { onMounted, ref } from 'vue';

import { useSonosStore } from '@/stores/sonos';
import Button from '@/components/basic/Button.vue';
import InputText from '@/components/basic/InputText.vue';
import SectionTitle from '@/components/basic/SectionTitle.vue';

const sonosStore = useSonosStore();
const { httpApiUrl, mp3ServerUrl } = storeToRefs(sonosStore);
const dirty = ref(false);

onMounted(() => {
    sonosStore.loadSettings().then(() => dirty.value = false);
});

async function save() {
    await sonosStore.saveSettings();
    dirty.value = false;
    console.log("Sonos settings saved"); // Using console.log for now
}
</script>
