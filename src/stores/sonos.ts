import { computed, ref } from 'vue';
import { defineStore, acceptHMRUpdate } from 'pinia';
import { useUserStore } from '@/stores/user';

export interface SonosSpeaker {
  id: string;
  name: string;
  available: boolean;
  volume?: number;
}

export interface PlayTrackRequest {
  speaker_id: string;
  track_url: string;
}

export interface SonosResponse {
  success: boolean;
  message: string;
}

export interface SonosPlayState {
  isPlaying: boolean;
  artist?: string;
  title?: string;
  position?: number;
  duration?: number;
}


// Helper function to make authenticated API requests to Sonos endpoints
async function request(endpoint: string, options?: RequestInit): Promise<Response> {
  const user = useUserStore();

  if (!options) {
    options = {};
  }

  options.headers = new Headers(options.headers);
  if (user.isLoggedIn) {
    options.headers.set('Authorization', 'Bearer ' + user.authToken);
  }
  options.headers.set('Accept-Version', '8');

  const response = await fetch('api' + endpoint, options);
  if (response.status == 401) {
    user.logout();
    throw response;
  }

  return response;
}

export const useSonosStore = defineStore('sonos', () => {
  // State
  const speakers = ref<SonosSpeaker[]>([]);
  const selectedSpeakerId = ref<string | null>(null);
  const isConnected = ref(false);
  const isLoading = ref(false);
  const playState = ref<SonosPlayState>({
    isPlaying: false,
    artist: '',
    title: '',
    position: 0,
    duration: 0
  });
  const lastError = ref<string | null>(null);

  // Computed
  const selectedSpeaker = computed(() => {
    if (!selectedSpeakerId.value) return null;
    return speakers.value.find(s => s.id === selectedSpeakerId.value) || null;
  });

  const availableSpeakers = computed(() => 
    speakers.value.filter(s => s.available)
  );

  const hasAvailableSpeakers = computed(() => 
    availableSpeakers.value.length > 0
  );

  // Actions
  const serviceAvailable = ref(true);
  const lastServiceCheck = ref(0);
  const SERVICE_CHECK_INTERVAL = 60000; // 1 minute

  async function updatePlayState() {
    if (!selectedSpeakerId.value) return;
    
    // Check service availability not more often than once per minute
    const now = Date.now();
    if (!serviceAvailable.value && (now - lastServiceCheck.value) < SERVICE_CHECK_INTERVAL) {
      return;
    }
    
    try {
      const response = await request(`/sonos/state/${selectedSpeakerId.value}`);
      if (response.ok) {
        serviceAvailable.value = true;
        const state = await response.json();
        playState.value = {
          isPlaying: state.is_playing,
          artist: state.artist,
          title: state.title,
          position: state.position,
          duration: state.duration
        };
      } else if (response.status === 404) {
        serviceAvailable.value = false;
        lastServiceCheck.value = now;
        console.warn('Sonos service is not available');
      }
    } catch (error) {
      serviceAvailable.value = false;
      lastServiceCheck.value = now;
      console.warn('Failed to connect to Sonos service:', error);
    }
  }

  async function loadSpeakers() {
    isLoading.value = true;
    lastError.value = null;

    try {
      const response = await request('/sonos/speakers');

      if (response.ok) {
        const data: SonosSpeaker[] = await response.json();
        speakers.value = data;
        isConnected.value = true;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.warn('Failed to load Sonos speakers:', error);
      speakers.value = [];
      isConnected.value = false;
      lastError.value = error instanceof Error ? error.message : 'Unknown error';
    } finally {
      isLoading.value = false;
    }
  }

  async function playTrack(speakerId: string, trackUrl: string): Promise<SonosResponse> {
    const requestPayload: PlayTrackRequest = {
      speaker_id: speakerId,
      track_url: trackUrl,
    };

    try {
      const response = await request('/sonos/play', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
      });

      if (response.ok) {
        return await response.json();
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.error('Failed to play track on Sonos:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  function selectSpeaker(speakerId: string | null) {
    if (speakerId === null || speakers.value.some(s => s.id === speakerId)) {
      selectedSpeakerId.value = speakerId;
      // Persist selection in localStorage
      if (speakerId) {
        localStorage.setItem('sonos_selected_speaker', speakerId);
      } else {
        localStorage.removeItem('sonos_selected_speaker');
      }
    }
  }

  function restoreSelectedSpeaker() {
    const saved = localStorage.getItem('sonos_selected_speaker');
    if (saved && speakers.value.some(s => s.id === saved)) {
      selectedSpeakerId.value = saved;
    }
  }

  function clearSelection() {
    selectedSpeakerId.value = null;
    localStorage.removeItem('sonos_selected_speaker');
  }

  return {
    // State
    speakers,
    selectedSpeakerId,
    isConnected,
    isLoading,
    lastError,
    playState,
    serviceAvailable,
    
    // Computed
    selectedSpeaker,
    availableSpeakers,
    hasAvailableSpeakers,
    
    // Actions
    loadSpeakers,
    playTrack,
    selectSpeaker,
    restoreSelectedSpeaker,
    clearSelection,
    updatePlayState,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useSonosStore, import.meta.hot));
}
