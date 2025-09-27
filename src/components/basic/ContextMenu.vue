<template>
  <div
    v-if="show"
    class="fixed bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-600 rounded-md shadow-lg z-50"
    :style="{ top: y + 'px', left: x + 'px' }"
    @click.stop
  >
    <ul>
      <li
        v-for="item in items"
        :key="item.label"
        @click="itemClick(item)"
        class="px-4 py-2 hover:bg-gray-100 dark:hover:bg-gray-700 cursor-pointer whitespace-nowrap"
      >
        {{ item.label }}
      </li>
    </ul>
  </div>
</template>

<script lang="ts" setup>
import { onMounted, onUnmounted } from 'vue';

export interface ContextMenuItem {
  label: string;
  action: () => void;
}

defineProps<{
  show: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
}>();

const emit = defineEmits(['close']);

function itemClick(item: ContextMenuItem) {
  item.action();
  emit('close');
}

const closeMenu = () => {
  emit('close');
};

onMounted(() => {
  window.addEventListener('click', closeMenu, { capture: true });
  window.addEventListener('contextmenu', closeMenu, { capture: true });
});

onUnmounted(() => {
  window.removeEventListener('click', closeMenu, { capture: true });
  window.removeEventListener('contextmenu', closeMenu, { capture: true });
});
</script>
