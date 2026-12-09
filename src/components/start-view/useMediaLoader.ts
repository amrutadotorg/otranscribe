/**
 * useMediaLoader.ts — Unified media loading hook for StartView
 *
 * Owns loading state and error state.
 * Replaces separate hooks (useLocalMedia, useYouTube, useOtrImport)
 * that duplicated the same navigate-and-wait choreography and shared UI state.
 */

import { useCallback, useEffect, useState } from 'react';
import type { AppView } from '../../App';
import type { OtrDocument } from '../../types/otr';
import { importOtrFile } from '../../modules/file-io/importFile';
import { parseHlsUrl } from '../../modules/hls/hlsUrl';
import { resolveHlsInput } from '../../modules/hls/bunnyResolver';

// ── URL validator (pure function, exported for UrlInputModal) ──────

export function validateYouTubeUrl(
  url: string,
  t: (key: string) => string,
): string | null {
  const patterns = [
    /youtube\.com\/watch\?.*v=[\w-]+/,
    /youtu\.be\/[\w-]+/,
    /youtube\.com\/embed\/[\w-]+/,
    /youtube\.com\/shorts\/[\w-]+/,
  ];
  if (patterns.some((p) => p.test(url))) return null;
  return t('error-youtube-url');
}

// ── Types ───────────────────────────────────────────────────────────

interface UseMediaLoaderOptions {
  onNavigate: (view: AppView) => void;
  loadLocalFile: (file: File) => Promise<void>;
  loadYouTube: (url: string) => Promise<void>;
  loadHls: (url: string, name: string) => Promise<void>;
  onOtrLoaded: (doc: OtrDocument) => void;
  t: (key: string) => string;
  pendingYouTubeUrl?: string | null;
  onYouTubePendingConsumed?: () => void;
}

interface UseMediaLoaderReturn {
  loading: boolean;
  error: string | null;
  loadLocal(file: File): Promise<void>;
  loadYouTubeUrl(url: string): Promise<void>;
  loadHlsUrl(url: string): Promise<void>;
  loadOtr(file: File): Promise<void>;
}

// ── Hook ────────────────────────────────────────────────────────────

export function useMediaLoader({
  onNavigate,
  loadLocalFile,
  loadYouTube,
  loadHls,
  onOtrLoaded,
  t,
  pendingYouTubeUrl,
  onYouTubePendingConsumed,
}: UseMediaLoaderOptions): UseMediaLoaderReturn {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Navigate to transcribe view and wait two animation frames so
  // #media-container is in the DOM before the player driver appends elements.
  const navigateAndWait = useCallback(async () => {
    onNavigate('transcribe');
    await new Promise<void>((r) =>
      requestAnimationFrame(() => requestAnimationFrame(() => r())),
    );
  }, [onNavigate]);

  // ── loadLocal ──────────────────────────────────────────────────────

  const loadLocal = useCallback(
    async (file: File) => {
      setError(null);
      setLoading(true);
      try {
        await navigateAndWait();
        await loadLocalFile(file);
      } catch (err) {
        setError(t('error-media-load'));
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [navigateAndWait, loadLocalFile, t],
  );

  // ── loadYouTubeUrl ─────────────────────────────────────────────────

  const loadYouTubeUrl = useCallback(
    async (url: string) => {
      setError(null);
      setLoading(true);
      try {
        await navigateAndWait();
        await loadYouTube(url);
      } catch (err) {
        setError(t('error-youtube-load'));
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [navigateAndWait, loadYouTube, t],
  );

  // ── loadHlsUrl ─────────────────────────────────────────────────────

  const loadHlsUrl = useCallback(
    async (url: string) => {
      setError(null);
      setLoading(true);
      try {
        const input = parseHlsUrl(url);
        if (!input) {
          setError(t('error-hls-url'));
          return;
        }

        // Resolve Bunny links and preflight the playlist before navigating, so
        // network/CORS failures stay visible on the start screen.
        const { playlistUrl, title } = await resolveHlsInput(input);
        await navigateAndWait();
        await loadHls(playlistUrl, title);
      } catch (err) {
        setError(t('error-hls-load'));
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [navigateAndWait, loadHls, t],
  );

  // ── loadOtr ────────────────────────────────────────────────────────

  const loadOtr = useCallback(
    async (file: File) => {
      setError(null);
      setLoading(true);
      try {
        const doc = await importOtrFile(file, t);
        onOtrLoaded(doc); // App.tsx handles navigation via onOtrLoaded → setPendingOtrDoc + navigate
      } catch (err) {
        setError(t('error-otr-import'));
        console.error(err);
      } finally {
        setLoading(false);
      }
    },
    [onOtrLoaded, t],
  );

  // ── Auto-load YouTube URL from ?video_url= query param ─────────────

  useEffect(() => {
    if (!pendingYouTubeUrl) return;
    // Consume the pending URL immediately to prevent double-trigger
    onYouTubePendingConsumed?.();
    // Remove the param from the browser URL to prevent re-load on refresh
    const cleanUrl =
      window.location.pathname +
      (window.location.hash ? window.location.hash : '');
    window.history.replaceState(null, '', cleanUrl);
    // Trigger the YouTube load flow
    loadYouTubeUrl(pendingYouTubeUrl);
  }, [pendingYouTubeUrl, loadYouTubeUrl, onYouTubePendingConsumed]);

  // ── Return ─────────────────────────────────────────────────────────

  return {
    loading,
    error,
    loadLocal,
    loadYouTubeUrl,
    loadHlsUrl,
    loadOtr,
  };
}
