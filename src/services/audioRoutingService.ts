import { useSonosStore } from '@/stores/sonos';
import { usePlaybackStore } from '@/stores/playback';
import { useMountDirsStore } from '@/stores/mount-dirs';

export class AudioRoutingService {
  /**
   * Determines whether to play locally or on Sonos based on current selection
   */
  get shouldUseSonos(): boolean {
    const sonos = useSonosStore();
    return sonos.selectedSpeaker !== null && sonos.isConnected;
  }

  get currentOutputDevice(): string {
    const sonos = useSonosStore();
    if (this.shouldUseSonos && sonos.selectedSpeaker) {
      return sonos.selectedSpeaker.name;
    }
    return 'Local';
  }

  /**
   * Play a single track, routing to the appropriate output
   */
  async playTrack(trackPath: string): Promise<boolean> {
    const sonos = useSonosStore();
    if (this.shouldUseSonos && sonos.selectedSpeaker) {
      return this.playOnSonos(trackPath, sonos);
    } else {
      return this.playLocally(trackPath);
    }
  }

  /**
   * Play a track locally using the existing playback system
   */
  private async playLocally(trackPath: string): Promise<boolean> {
    try {
      const playback = usePlaybackStore();
      
      // Clear current playlist and add the single track
      playback.clear();
      playback.queueTracks([trackPath]);
      
      // Start playback by playing first track
      if (playback.playlist.length > 0) {
        playback.play(playback.playlist[0]);
        return true;
      }
      return false;
    } catch (error) {
      console.error('Failed to play track locally:', error);
      return false;
    }
  }

  /**
   * Play a track on Sonos using the API
   */
  private async playOnSonos(trackPath: string, sonos: ReturnType<typeof useSonosStore>): Promise<boolean> {
    if (!sonos.selectedSpeaker) {
      console.error('No Sonos speaker selected');
      return false;
    }

    try {
      const response = await sonos.playTrack(
        sonos.selectedSpeaker.id,
        trackPath
      );

      if (response.success) {
        // Also update local playback store to reflect the current track.
        // This won't start local playback, but it will enable player controls like next/prev.
        const playback = usePlaybackStore();
        playback.clear();
        playback.queueTracks([trackPath]);
        if (playback.playlist.length > 0) {
          playback.play(playback.playlist[0]);
        }
        console.log(`Playing "${trackPath}" on Sonos speaker: ${sonos.selectedSpeaker.name}`);
        return true;
      } else {
        console.error('Sonos playback failed:', response.message);
        // Fallback to local playback if Sonos fails
        return this.playLocally(trackPath);
      }
    } catch (error) {
      console.error('Failed to play track on Sonos:', error);
      // Fallback to local playback on error
      return this.playLocally(trackPath);
    }
  }

  /**
   * Start a queue (playlist, album or the current right-side queue) on the
   * active output. Returns "sonos" if the queue was handed to Sonos as an
   * m3u, "failed" if Sonos rejected it (the error is shown on the output
   * button) and "no-sonos" if local playback is responsible.
   */
  async startQueue(songs: string[]): Promise<"sonos" | "failed" | "no-sonos"> {
    const sonos = useSonosStore();
    if (!(this.shouldUseSonos && sonos.selectedSpeaker) || songs.length === 0) {
      return "no-sonos";
    }
    if (songs.length === 1) {
      return (await this.playOnSonos(songs[0], sonos)) ? "sonos" : "failed";
    }
    const response = await sonos.playQueue(sonos.selectedSpeaker.id, songs);
    if (!response.success) {
      console.error('Failed to play queue on Sonos:', response.message);
      return "failed";
    }
    return "sonos";
  }

  /**
   * Get current playback status information
   */
  get playbackInfo() {
    const sonos = useSonosStore();
    return {
      outputDevice: this.currentOutputDevice,
      isUsingSonos: this.shouldUseSonos,
      sonosConnected: sonos.isConnected,
      availableSpeakers: sonos.availableSpeakers.length,
      selectedSpeaker: sonos.selectedSpeaker?.name || null,
    };
  }
}

// Create a singleton instance
export const audioRoutingService = new AudioRoutingService();

// Export as default for easier importing
export default audioRoutingService;
