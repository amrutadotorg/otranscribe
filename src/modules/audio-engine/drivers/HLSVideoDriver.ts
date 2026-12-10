/**
 * HLSVideoDriver.ts — Driver for remote HLS streams (Bunny Stream, .m3u8).
 *
 * Safari/iOS play HLS natively through a <video> element. Other browsers get a
 * lazily imported `hls.js`; the library lives in its own chunk and is excluded
 * from the PWA precache (HLS is online-only).
 */

import type { PlayerDriver } from '../../../types/player';
import type Hls from 'hls.js';

export class HLSVideoDriver implements PlayerDriver {
  private _video: HTMLVideoElement;
  private _hls: Hls | null = null;
  private _destroyed = false;
  private _ready = false;
  private _status: 'playing' | 'paused' | 'inactive' = 'paused';

  constructor(source: string, onPlayPause?: (status: string) => void) {
    this._video = document.createElement('video');
    this._video.className = 'video-player';
    this._video.style.cssText =
      'width: 100%; height: 100%; display: block; background: #000; object-fit: contain;';
    this._video.playsInline = true;
    this._video.preload = 'metadata';

    const container =
      document.getElementById('media-container') || document.body;
    container.appendChild(this._video);

    this._video.addEventListener('play', () => {
      this._status = 'playing';
      onPlayPause?.(this._status);
    });
    this._video.addEventListener('pause', () => {
      this._status = 'paused';
      onPlayPause?.(this._status);
    });
    this._video.addEventListener('loadedmetadata', () => {
      this._ready = true;
    });
    this._video.addEventListener('error', () => {
      console.error('[HLS] Video element error');
    });

    void this._attach(source);
  }

  private async _attach(source: string): Promise<void> {
    if (this._video.canPlayType('application/vnd.apple.mpegurl')) {
      this._video.src = source;
      this._video.load();
      return;
    }

    try {
      const { default: HlsCtor } = await import('hls.js');
      if (this._destroyed) return;

      if (!HlsCtor.isSupported()) {
        console.error(
          '[HLS] MediaSource is unavailable and native HLS is not supported',
        );
        return;
      }

      const hls = new HlsCtor();
      this._hls = hls;
      hls.on(HlsCtor.Events.ERROR, (_event, data) => {
        if (data.fatal) {
          console.error('[HLS] Fatal playback error:', data.type, data.details);
        }
      });
      hls.loadSource(source);
      hls.attachMedia(this._video);
    } catch (err) {
      console.error('[HLS] Failed to initialise hls.js:', err);
    }
  }

  play(): void {
    this._status = 'playing';
    void this._video.play();
  }

  pause(): void {
    this._status = 'paused';
    this._video.pause();
  }

  getTime(): number {
    return this._video.currentTime;
  }

  setTime(seconds: number, fast = false): void {
    const t = Math.max(0, seconds);
    if (fast && typeof this._video.fastSeek === 'function') {
      this._video.fastSeek(t);
    } else {
      this._video.currentTime = t;
    }
  }

  getStatus(): 'playing' | 'paused' | 'inactive' {
    return this._destroyed ? 'inactive' : this._status;
  }

  getLength(): number {
    const duration = this._video.duration;
    return Number.isFinite(duration) ? duration : 0;
  }

  isReady(): boolean {
    return !this._destroyed && this._ready;
  }

  getSpeed(): number {
    return this._video.playbackRate;
  }

  setSpeed(speed: number): void {
    this._video.playbackRate = speed;
  }

  destroy(): void {
    if (this._destroyed) return;
    this._destroyed = true;
    this._hls?.destroy();
    this._hls = null;
    this._video.pause();
    this._video.remove();
  }
}
