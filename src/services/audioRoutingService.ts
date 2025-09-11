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
      // Create the full Polaris audio URL
      const trackUrl = this.getFullTrackUrl(trackPath);
      
      const response = await sonos.playTrack(
        sonos.selectedSpeaker.id,
        trackUrl
      );

      if (response.success) {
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
   * Constructs the full URL to a track for Sonos to access
   */
  private getFullTrackUrl(trackPath: string): string {
    const mountDirs = useMountDirsStore();
    
    // Split path to get source name and remaining path
    const [sourceName, ...remainingPath] = trackPath.split('/');
    
    // Find the source configuration to get its location
    const sourceConfig = mountDirs.listing.find(dir => dir.name === sourceName);
    if (!sourceConfig) {
      console.error(`Source "${sourceName}" not found in configuration`);
      return '';
    }

    // Get the source path without the first directory component
    const sourceParts = sourceConfig.source.split('/').filter(part => part.length > 0);
    const sourcePath = sourceParts.slice(2).join('/');
    
    // Combine the modified source path with the remaining path
    const fullServerPath = `${sourcePath}/${remainingPath.join('/')}`;
    
    // Return the server path directly (no need for API URL when using direct file access)
    return fullServerPath;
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
