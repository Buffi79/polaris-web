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
  volume?: number;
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
    duration: 0,
    volume: 0
  });
  const lastError = ref<string | null>(null);
  // Signatur (paths.join('|')) der zuletzt an Sonos gepushten Queue. Die
  // Player-Leiste pusht nur, wenn die aktuelle Queue davon abweicht —
  // sonst wird der bestehende Transport resumiert.
  const lastPushedQueue = ref<string | null>(null);
  const httpApiUrl = ref('');
  const mp3Server = ref('');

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
          duration: state.duration,
          volume: state.volume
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
        const result = await response.json();
        // Immediately update state after successful play
        if (result.success) {
          await updatePlayState();
        }
        return result;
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

  async function playPlaylist(speakerId: string, folderPath: string): Promise<SonosResponse> {
    const requestPayload = {
      speaker_id: speakerId,
      track_url: folderPath,
    };

    try {
      const response = await request("/sonos/playlist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestPayload),
      });

      if (response.ok) {
        const result = await response.json();
        // Immediately update state after successful playlist play
        if (result.success) {
          await updatePlayState();
        }
        return result;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.error("Failed to play playlist on Sonos:", error);
      return {
        success: false,
        message: error instanceof Error ? error.message : "Unknown error",
      };
    }
  }

  async function playQueue(speakerId: string, tracks: string[]): Promise<SonosResponse> {
    try {
      const response = await request('/sonos/queue', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ speaker_id: speakerId, tracks }),
      });

      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          lastError.value = null;
          lastPushedQueue.value = tracks.join('|');
          await updatePlayState();
        } else {
          lastError.value = result.message || 'Sonos queue playback failed';
        }
        return result;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      console.error('Failed to play queue on Sonos:', error);
      lastError.value = error instanceof Error ? error.message : 'Unknown error';
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  async function togglePlayPause(): Promise<SonosResponse | undefined> {
    if (!selectedSpeakerId.value) return;
    try {
      const response = await request(`/sonos/play_pause/${selectedSpeakerId.value}`, {
        method: 'POST',
      });

      if (response.ok) {
        const data = await response.json();
        // Optimistically update state, will be corrected by next poll
        if (data.success) {
          playState.value.isPlaying = !playState.value.isPlaying;
          lastError.value = null;
        } else {
          lastError.value = data.message || 'Sonos play/pause failed';
          console.error('Sonos play/pause failed:', data.message);
        }
        return data;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      lastError.value = message;
      console.error('Failed to toggle play/pause on Sonos:', error);
      return {
        success: false,
        message,
      };
    }
  }

  function setSonosVolume(volume: number): void {
    if (!selectedSpeakerId.value) return;
    const volumeInt = Math.round(volume * 100);

    // This is a fire-and-forget call. The UI in Player.vue handles optimistic updates.
    // The state will be corrected by the next poll if the request fails.
    request(`/sonos/volume/${selectedSpeakerId.value}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ volume: volumeInt }),
    })
    .then(response => {
      if (!response.ok) {
        // Log the error, but don't throw, as this is fire-and-forget.
        console.error(`Failed to set Sonos volume: HTTP ${response.status}: ${response.statusText}`);
      }
    })
    .catch(error => {
      console.error('Failed to set Sonos volume:', error);
    });
  }

  async function seek(position: number) {
    if (!selectedSpeakerId.value) return;
    await request(`/sonos/seek/${selectedSpeakerId.value}`, {
      method: 'POST',
      body: JSON.stringify({ position: Math.round(position) }),
    });
    updatePlayState();
  }

  async function nextTrack(): Promise<SonosResponse | undefined> {
    if (!selectedSpeakerId.value) return;
    try {
      const response = await request(`/sonos/next/${selectedSpeakerId.value}`, {
        method: 'POST',
      });

      if (response.ok) {
        // The state will be updated by the next poll, but we can trigger one immediately
        updatePlayState();
        const result = await response.json();
        // Immediately update state after successful play
        if (result.success) {
          lastError.value = null;
          await updatePlayState();
        } else {
          lastError.value = result.message || 'Sonos next track failed';
          console.error('Sonos next track failed:', result.message);
        }
        return result;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      lastError.value = message;
      console.error('Failed to skip to next track on Sonos:', error);
      return {
        success: false,
        message,
      };
    }
  }

  async function previousTrack(): Promise<SonosResponse | undefined> {
    if (!selectedSpeakerId.value) return;
    try {
      const response = await request(`/sonos/previous/${selectedSpeakerId.value}`, {
        method: 'POST',
      });

      if (response.ok) {
        // The state will be updated by the next poll, but we can trigger one immediately
        updatePlayState();
        const result = await response.json();
        // Immediately update state after successful play
        if (result.success) {
          lastError.value = null;
          await updatePlayState();
        } else {
          lastError.value = result.message || 'Sonos previous track failed';
          console.error('Sonos previous track failed:', result.message);
        }
        return result;
      } else {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      lastError.value = message;
      console.error('Failed to skip to previous track on Sonos:', error);
      return {
        success: false,
        message,
      };
    }
  }

  async function selectSpeaker(speakerId: string | null) {
    if (speakerId === null || speakers.value.some(s => s.id === speakerId)) {
      selectedSpeakerId.value = speakerId;
      // Persist selection in localStorage
      if (speakerId) {
        localStorage.setItem('sonos_selected_speaker', speakerId);
        await updatePlayState();
      } else {
        localStorage.removeItem('sonos_selected_speaker');
        // Reset sonos state when switching to local
        playState.value = {
          isPlaying: false,
          artist: '',
          title: '',
          position: 0,
          duration: 0,
          volume: 0
        };
      }
    }
  }

  function restoreSelectedSpeaker() {
    const saved = localStorage.getItem('sonos_selected_speaker');
    if (saved && speakers.value.some(s => s.id === saved)) {
      // Don't await, let it run in the background on startup
      selectSpeaker(saved);
    }
  }

  function clearSelection() {
    selectedSpeakerId.value = null;
    localStorage.removeItem('sonos_selected_speaker');
  }

  async function loadSettings() {
    try {
      const response = await request('/sonos/settings');
      if (response.ok) {
        const settings = await response.json();
        httpApiUrl.value = settings.http_api_url || '';
        mp3Server.value = settings.mp3_server || '';
      }
    } catch (e) {
      console.error('Failed to load Sonos settings', e);
    }
  }

  async function saveSettings() {
    const response = await request('/sonos/settings', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        http_api_url: httpApiUrl.value,
        mp3_server_url: mp3Server.value,
      })
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }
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
    httpApiUrl,
    mp3Server,

    // Computed
    selectedSpeaker,
    availableSpeakers,
    hasAvailableSpeakers,

    // Actions
    loadSpeakers,
    playTrack,
    playPlaylist,
    playQueue,
    lastPushedQueue,
    selectSpeaker,
    restoreSelectedSpeaker,
    togglePlayPause,
    setSonosVolume,
    seek,
    nextTrack,
    previousTrack,
    clearSelection,
    updatePlayState,
    loadSettings,
    saveSettings,
  };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useSonosStore, import.meta.hot));
}