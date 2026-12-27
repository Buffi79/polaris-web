<template>
	<div data-pw="player" class="relative flex items-center px-8 py-4 bg-ls-0 dark:bg-ds-900 whitespace-nowrap">
		<audio ref="htmlAudio" v-if="audioURL" :src="audioURL" @timeupdate="onTimeUpdate" @error="onPlaybackError"
			@ended="onEnded" @pause="onPaused" @playing="onPlaying" @waiting="onWaiting" />
		<PlayerAlbum class="basis-80 min-w-0 grow shrink" />
		<PlayerSong :seconds-played="secondsPlayed" :duration="duration" :progress="trackProgress" @seek="seekTo"
			class="grow-[8] basis-80 min-w-32 mx-16" />
		<PlayerControls class="basis-80 min-w-0 grow shrink" v-model:volume="volume" :paused="paused"
			:buffering="buffering" :error="error" @play="play" @pause="pause" @previous="skipPrevious"
			@next="skipNext" />
		<span v-if="sonosError" class="ml-3 text-xs text-red-600 dark:text-red-400 truncate max-w-xs"
			:title="sonosError">⚠ {{ sonosError }}</span>
	</div>
</template>
 
<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, Ref, ref, useTemplateRef, watch } from "vue";

import { makeAudioURL, makeThumbnailURL } from "@/api/endpoints";
import PlayerAlbum from "@/components/playback/PlayerAlbum.vue";
import PlayerControls from "@/components/playback/PlayerControls.vue";
import PlayerSong from "@/components/playback/PlayerSong.vue";
import notify from "@/notify";
import { usePlaybackStore } from "@/stores/playback";
import { useSonosStore } from "@/stores/sonos";
import audioRoutingService from "@/services/audioRoutingService";
import { useTimeoutPoll } from "@vueuse/core";
import { formatSong } from "@/format";

const playback = usePlaybackStore();
const sonos = useSonosStore();

const secondsPlayed = ref(0);
const duration = ref(1);
const isPaused = ref(true);
const buffering = ref(false);
const error: Ref<string | null> = ref(null);
const sonosError = ref<string | null>(null);
let sonosErrorTimer: ReturnType<typeof setTimeout> | undefined;
const htmlAudio = useTemplateRef("htmlAudio");

// Show a transient error message in the player bar when a Sonos command fails.
function showSonosError(message: string | undefined) {
	sonosError.value = message || "Sonos command failed";
	clearTimeout(sonosErrorTimer);
	sonosErrorTimer = setTimeout(() => {
		sonosError.value = null;
	}, 6000);
}

// Computed property for pause state (local or Sonos)
const paused = computed(() => {
  if (sonos.selectedSpeaker) {
    return !sonos.playState.isPlaying;
  }
  return isPaused.value;
});

// Watch Sonos playback state changes
watch(() => sonos.playState.isPlaying, (isPlaying) => {
  if (sonos.selectedSpeaker) {
    isPaused.value = !isPlaying;
  }
});

// Watch Sonos playback state for progress
watch(() => sonos.playState, (state) => {
  if (sonos.selectedSpeaker) {
    secondsPlayed.value = state.position || 0;
    duration.value = state.duration || 1;
  }
}, { deep: true });

const audioURL = computed(() => playback.currentTrack ? makeAudioURL(playback.currentTrack.path) : null);
const artworkURL = computed(() => playback.currentSong?.artwork ? makeThumbnailURL(playback.currentSong.artwork, "small") : null);

// Debounce the volume change to avoid sending too many requests, but flush it on mouseup for responsiveness.
// Pinia actions return a promise, which makes useDebounceFn return a function without a .flush() method.
// We wrap the action in a true void-returning function to get the desired behavior.
function setSonosVolumeSync(volume: number): void {
  void sonos.setSonosVolume(volume);
}

let debounceTimer: number | undefined;
let lastVolumeValue: number | undefined;
const debouncedSetSonosVolume = Object.assign(
  (value: number) => {
    lastVolumeValue = value;
    clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      if (lastVolumeValue !== undefined) {
        setSonosVolumeSync(lastVolumeValue);
        lastVolumeValue = undefined;
      }
    }, 400);
  },
  {
    flush: () => {
      clearTimeout(debounceTimer);
      if (lastVolumeValue !== undefined) {
        setSonosVolumeSync(lastVolumeValue);
        lastVolumeValue = undefined;
      }
    },
  }
);

const volume = computed({
  get: () => {
    if (sonos.selectedSpeaker) {
      return (sonos.playState.volume || 0) / 100;
    }
    return playback.volume;
  },
  set: (value) => {
    if (sonos.selectedSpeaker) {
      // Optimistically update UI for smoothness, then send debounced API call
      sonos.playState.volume = Math.round(value * 100);
      debouncedSetSonosVolume(value);
    } else {
      playback.setVolume(value);
    }
  },
});

// Poll Sonos state every 60s when a Sonos speaker is selected
const pollInterval = computed(() => sonos.selectedSpeaker ? 60000 : 1000 / 60);

useTimeoutPoll(() => {
  if (sonos.selectedSpeaker) {
    sonos.updatePlayState();
  } else if (htmlAudio.value) {
    secondsPlayed.value = htmlAudio.value.currentTime;
    duration.value = htmlAudio.value.duration || 1;
  }
}, pollInterval, { immediate: true });



const trackProgress = computed(() => {
	if (isNaN(duration.value)) {
		return 0;
	}
	if (duration.value == 0) {
		return 1;
	}
	return Math.max(0, Math.min(secondsPlayed.value / duration.value, 1));
});

watch(audioURL, () => {
	if (!sonos.selectedSpeaker) playFromStart();
});

watch([volume, htmlAudio], () => {
	if (htmlAudio.value && !sonos.selectedSpeaker) {
		htmlAudio.value.volume = Math.pow(volume.value, 3);
	}
});

function handleMouseUp() {
	// When the user releases the mouse, immediately send the pending volume change.
	debouncedSetSonosVolume.flush();
}

onMounted(() => {
	if (playback.elapsedSeconds && playback.elapsedSeconds > 0) {
		seekTo(playback.elapsedSeconds);
	}

	if (navigator.mediaSession && navigator.mediaSession.setActionHandler) {
		navigator.mediaSession.setActionHandler("previoustrack", skipPrevious);
		navigator.mediaSession.setActionHandler("nexttrack", skipNext);
	}
	window.addEventListener('mouseup', handleMouseUp);
});

onUnmounted(() => {
	window.removeEventListener('mouseup', handleMouseUp);
});

function playFromStart() {
	nextTick(async () => {
		if (!htmlAudio.value) {
			return;
		}
		error.value = null;
		isPaused.value = false;
		buffering.value = false;
		try {
			await htmlAudio.value.play();
			htmlAudio.value.currentTime = 0;
		} catch (e) {
			// https://developer.chrome.com/blog/play-request-was-interrupted/
			// This .play() promise will be rejected if we skip to a different
			// song while it is in progress.
		}
	});
}

async function play() {
	if (sonos.selectedSpeaker) {
		// Solange Sonos nicht auf dem Stand der Rechts-Queue ist, wird die
		// Queue gepusht; erst wenn die Signatur uebereinstimmt (Pause ->
		// Play), wird der bestehende Transport resumiert.
		const queue = playback.playlist;
		const signature = queue.map(e => e.path).join('|');
		if (queue.length > 0 && sonos.lastPushedQueue !== signature) {
			const routed = await audioRoutingService.startQueue(queue.map(e => e.path));
			if (routed !== "no-sonos") {
				// Sonos hat die Queue (oder der Fehler steht am Speaker-Button);
				// den alten Transport nicht weiterbedienen.
				playback.play(queue[0]);
				return;
			}
		}
		const result = await sonos.togglePlayPause();
		if (result && !result.success) {
			showSonosError(result.message || "Sonos play/pause failed");
		}
		return;
	}
	if (htmlAudio.value) {
		htmlAudio.value.play();
		isPaused.value = false;
	}
}

async function pause() {
	if (sonos.selectedSpeaker) {
		const result = await sonos.togglePlayPause();
		if (result && !result.success) {
			showSonosError(result.message || "Sonos play/pause failed");
		}
		return;
	}
	if (htmlAudio.value) {
		htmlAudio.value.pause();
		isPaused.value = true;
		buffering.value = false;
	}
}

async function skipPrevious() {
	if (sonos.selectedSpeaker) {
		const result = await sonos.previousTrack();
		if (result && !result.success) {
			showSonosError(result.message);
		}
		return;
	}
	const oldTrack = playback.currentTrack;
	const newTrack = await playback.previous();
	if (newTrack?.key == oldTrack?.key) {
		playFromStart();
	}
}

async function skipNext() {
	if (sonos.selectedSpeaker) {
		const result = await sonos.nextTrack();
		if (result && !result.success) {
			showSonosError(result.message);
		}
		return;
	}
	const oldTrack = playback.currentTrack;
	const newTrack = await playback.next();
	if (newTrack?.key == oldTrack?.key) {
		playFromStart();
	}
}

function seekTo(seconds: number) {
	if (sonos.selectedSpeaker) {
		sonos.seek(seconds);
		return;
	}
	if (!htmlAudio.value) {
		return;
	}
	htmlAudio.value.currentTime = seconds;
}

function onEnded(event: Event) {
	isPaused.value = true;
	buffering.value = false;
	skipNext();
}

function onPaused(event: Event) {
	buffering.value = false;
	isPaused.value = true;
}

function onPlaying(event: Event) {
	isPaused.value = false;
	buffering.value = false;
}

function onWaiting(event: Event) {
	isPaused.value = false;
	buffering.value = true;
}

function onTimeUpdate(event: Event) {
	if (!htmlAudio.value) {
		return;
	}
	playback.setDuration(htmlAudio.value.duration || 1);
	playback.setElapsedSeconds(htmlAudio.value.currentTime);
}

function onPlaybackError(event: Event) {
	const songInfo = playback.currentSong ? formatSong(playback.currentSong) : "Unknown Song";
	const errorPrefix = `'${songInfo}' could not be played because `;
	const mediaError = (event.target as HTMLAudioElement).error;
	if (!mediaError) {
		return;
	}
	let errorText;
	switch (mediaError.code) {
		case mediaError.MEDIA_ERR_NETWORK:
			errorText = errorPrefix + "of a network error.";
			break;
		case mediaError.MEDIA_ERR_DECODE:
			errorText = errorPrefix + "of a decoding error.";
			break;
		case mediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
			errorText = errorPrefix + "it is not a suitable source of audio.";
			break;
		default:
			errorText = errorPrefix + `of an unknown error ('${mediaError.code}').`;
			break;
	}
	pause();
	error.value = errorText;
	notify("Playback Error", artworkURL.value, errorText);
}
</script>
