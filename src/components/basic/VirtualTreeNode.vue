<template>
    <div data-pw="node" tabindex="0"
        class="group flex items-center px-2 py-1 rounded-sm cursor-pointer hover:bg-ls-100 dark:hover:bg-ds-800"
        :class="rootClass" :style="rootStyle" 
        @contextmenu="onContextMenu">
        <button type="button" @mousedown.prevent @click.stop="toggle" data-pw="toggle" class="size-7 pt-1"
            :class="{ invisible: node.leaf }" tabindex="-1">
            <Spinner v-if="node.loading" class="mb-1 ml-1 mr-3" />
            <span v-else :class="iconClass" class="material-icons-round -mt-0.5">
                {{ expanded ? "expand_more" : "chevron_right" }}
            </span>
        </button>
        <span v-text="node.icon" :class="iconClass" class="material-icons-round mr-2" />
        <span v-text="props.node.label" class="text-nowrap" />
        
        <ContextMenu 
            :show="contextMenuVisible"
            :x="contextMenuX"
            :y="contextMenuY"
            :items="contextMenuItems"
            @close="closeContextMenu"
        />
    </div>
</template>

<script setup lang="ts" generic="T extends Node">
import { computed, StyleValue, ref } from 'vue';

import Spinner from '@/components/basic/Spinner.vue';
import ContextMenu from '@/components/basic/ContextMenu.vue';
import { Node } from "@/components/basic/VirtualTree.vue";
import type { ContextMenuItem } from '@/components/basic/ContextMenu.vue';
import { useSonosStore } from '@/stores/sonos';
import { useUserStore } from '@/stores/user';

const props = defineProps<{
    node: T,
    expanded: boolean,
    selected: boolean,
    focused: boolean,
}>();

const emit = defineEmits<{
    'node-toggle': [node: T],
}>();

const contextMenuVisible = ref(false);
const contextMenuX = ref(0);
const contextMenuY = ref(0);
const sonosStore = useSonosStore();

function toggle() {
    emit('node-toggle', props.node);
}

function onContextMenu(event: MouseEvent) {
    // Verhindere das Standard-Browser-Kontext-Menü
    event.preventDefault();
    event.stopPropagation();
    
    // Nur für Ordner (nicht-leaf Nodes) das Kontext-Menü anzeigen
    if (!props.node.leaf) {
        contextMenuX.value = event.clientX;
        contextMenuY.value = event.clientY;
        contextMenuVisible.value = true;
    }
}

function closeContextMenu() {
    contextMenuVisible.value = false;
}

async function playOnSonos() {
    // Verwende den aktuell ausgewählten Sonos-Speaker
    if (!sonosStore.selectedSpeakerId) {
        console.warn('Kein Sonos-Speaker ausgewählt');
        return;
    }

    try {
        await playFolderOnSonos(sonosStore.selectedSpeakerId, props.node.key);
        console.log(`Ordner "${props.node.label}" wird auf Sonos abgespielt`);
    } catch (error) {
        console.error('Fehler beim Abspielen auf Sonos:', error);
    }
}

// Neue Funktion für die /api/sonos/playlist API
async function playFolderOnSonos(speakerId: string, folderPath: string): Promise<void> {
    const requestPayload = {
        speaker_id: speakerId,
        track_url: folderPath,
    };

    const user = useUserStore();
    const headers = new Headers({
        'Content-Type': 'application/json',
        'Accept-Version': '8',
    });
    
    if (user.isLoggedIn) {
        headers.set('Authorization', 'Bearer ' + user.authToken);
    }

    const response = await fetch('/api/sonos/playlist', {
        method: 'POST',
        headers,
        body: JSON.stringify(requestPayload),
    });

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
}

const contextMenuItems = computed((): ContextMenuItem[] => {
    if (props.node.leaf) {
        return [];
    }
    
    return [
        {
            label: 'Auf Sonos abspielen',
            action: () => playOnSonos()
        }
    ];
});

const rootClass = computed(() => {
    return [
        props.selected ? "!bg-accent-100 text-accent-700 dark:!bg-accent-900 dark:text-accent-200" : "text-ls-700 dark:text-ds-300 dark:hover:text-ds-200",
        props.focused ? "outline-1 -outline-offset-2 outline-dotted outline-accent-500" : "",
    ];
});

const iconClass = computed(() => {
    return [
        props.selected ? "text-accent-700 dark:text-accent-300" : "text-ls-400 dark:text-ds-500 dark:group-hover:text-ds-400",
    ];
});

const rootStyle = computed((): StyleValue => {
    return {
        "margin-left": `${16 * props.node.depth}px`,
    }
});

</script>
