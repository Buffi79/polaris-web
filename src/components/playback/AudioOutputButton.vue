<template>
  <div class="relative">
    <!-- Audio Output Button and Speaker Name -->
    <div class="flex flex-col items-center">
      <button
        @click="toggleModal"
        class="material-icons-round size-11 mb-0.5 text-2xl text-center
               rounded-lg border border-ls-0 dark:border-ds-900
               cursor-pointer text-ls-900 dark:text-ds-0 
               hover:border-ls-200 dark:hover:border-ds-700 
               hover:bg-ls-50 dark:hover:bg-white/5 
               active:py-px"
        :class="{
          'text-accent-600 dark:text-accent-500': selectedSpeaker,
          'text-ls-900 dark:text-ds-0': !selectedSpeaker
        }"
        :title="selectedSpeaker ? `Playing on: ${selectedSpeaker.name}` : 'Audio Output: Local'"
      >
        {{ selectedSpeaker ? 'speaker' : 'headset' }}
      </button>
      
      <!-- Speaker Name -->
      <span v-if="selectedSpeaker" 
            class="text-xs text-accent-600 dark:text-accent-500 mt-1">
        {{ selectedSpeaker.name }}
      </span>
    </div>

    <!-- Speaker Selection Modal -->
    <Teleport to="body">
      <div
        v-if="showModal"
        class="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50"
        @click="closeModal"
      >
        <div
          @click.stop
          class="bg-ls-0 dark:bg-ds-900 rounded-lg shadow-xl min-w-80 max-w-md mx-4
                 border border-ls-200 dark:border-ds-700"
        >
          <!-- Modal Header -->
          <div class="px-6 py-4 border-b border-ls-200 dark:border-ds-700">
            <h2 class="text-lg font-semibold text-ls-900 dark:text-ds-0">
              Connect to a device
            </h2>
          </div>

          <!-- Modal Content -->
          <div class="p-2">
            <!-- Service Not Available Warning -->
            <div v-if="sonos.selectedSpeaker && !sonos.serviceAvailable" 
                 class="flex items-center justify-center p-4 mb-2 bg-yellow-50 dark:bg-yellow-900/20 
                        text-yellow-800 dark:text-yellow-200 rounded-md">
              <span class="material-icons-round mr-2">warning</span>
              <span>Sonos service is not available</span>
            </div>

            <!-- Last Sonos Error -->
            <div v-if="sonos.lastError" 
                 class="flex items-center justify-center p-4 mb-2 bg-red-50 dark:bg-red-900/20 
                        text-red-800 dark:text-red-200 rounded-md">
              <span class="material-icons-round mr-2">error</span>
              <span>{{ sonos.lastError }}</span>
            </div>

            <!-- Loading State -->
            <div v-if="sonos.isLoading" class="flex items-center justify-center py-8">
              <Spinner class="text-ls-700 dark:text-ls-500" />
              <span class="ml-3 text-ls-700 dark:text-ds-300">Loading speakers...</span>
            </div>

            <!-- Speakers List -->
            <div v-else class="space-y-1">
              <!-- Local Playback Option -->
              <button
                @click="selectOutput(null)"
                class="w-full flex items-center px-4 py-3 rounded-lg text-left
                       hover:bg-ls-100 dark:hover:bg-ds-800
                       transition-colors duration-150"
                :class="{
                  'bg-green-50 dark:bg-green-900/20': !selectedSpeaker,
                  'text-green-600 dark:text-green-400': !selectedSpeaker
                }"
              >
                <span class="material-icons-round mr-3 text-2xl">
                  headset
                </span>
                <div class="flex-1">
                  <div class="font-medium">This Device</div>
                  <div class="text-sm text-ls-600 dark:text-ds-400">
                    {{ !selectedSpeaker ? 'LISTENING ON' : 'Local playback' }}
                  </div>
                </div>
                <span v-if="!selectedSpeaker" class="material-icons-round text-green-600 dark:text-green-400">
                  check_circle
                </span>
              </button>

              <!-- Sonos Speakers -->
              <button
                v-for="speaker in sonos.availableSpeakers"
                :key="speaker.id"
                @click="selectOutput(speaker.id)"
                class="w-full flex items-center px-4 py-3 rounded-lg text-left
                       hover:bg-ls-100 dark:hover:bg-ds-800
                       transition-colors duration-150"
                :class="{
                  'bg-green-50 dark:bg-green-900/20': selectedSpeaker?.id === speaker.id,
                  'text-green-600 dark:text-green-400': selectedSpeaker?.id === speaker.id
                }"
              >
                <span class="material-icons-round mr-3 text-2xl">
                  speaker
                </span>
                <div class="flex-1">
                  <div class="font-medium">{{ speaker.name }}</div>
                  <div class="text-sm text-ls-600 dark:text-ds-400">
                    {{ selectedSpeaker?.id === speaker.id ? 'LISTENING ON' : 'Sonos' }}
                  </div>
                </div>
                <span v-if="selectedSpeaker?.id === speaker.id" class="material-icons-round text-green-600 dark:text-green-400">
                  check_circle
                </span>
              </button>

              <!-- No speakers available -->
              <div 
                v-if="!sonos.hasAvailableSpeakers && !sonos.isLoading"
                class="px-4 py-6 text-center text-ls-600 dark:text-ds-400"
              >
                <span class="material-icons-round text-4xl mb-2 opacity-50">
                  speaker_notes_off
                </span>
                <div>No Sonos speakers found</div>
                <div class="text-sm mt-1">
                  Make sure your Sonos system is online
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useSonosStore } from '@/stores/sonos';
import Spinner from '@/components/basic/Spinner.vue';

const sonos = useSonosStore();
const showModal = ref(false);

const selectedSpeaker = computed(() => sonos.selectedSpeaker);

function toggleModal() {
  if (showModal.value) {
    closeModal();
  } else {
    openModal();
  }
}

function openModal() {
  showModal.value = true;
  // Refresh speakers list when opening modal
  sonos.loadSpeakers();
}

function closeModal() {
  showModal.value = false;
}

async function selectOutput(speakerId: string | null) {
  await sonos.selectSpeaker(speakerId);
  closeModal();
}

</script>

<style scoped>
/* Custom scrollbar for speakers list if needed */
.space-y-1 {
  max-height: 400px;
  overflow-y: auto;
}
</style>
