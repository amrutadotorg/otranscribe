/**
 * PlayerContext.test.tsx — Unit tests for PlayerContext
 */

import { describe, it, expect } from 'bun:test';
import { createRoot } from 'react-dom/client';
import { act } from 'react';
import { PlayerProvider, usePlayer } from '../PlayerContext';

// Simple component to extract context value
function TestComponent({
  onMount,
}: {
  onMount: (ctx: ReturnType<typeof usePlayer>) => void;
}) {
  const ctx = usePlayer();
  onMount(ctx);
  return <div data-testid="test-comp">Ready</div>;
}

// React 19 testing environment setup
(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

describe('PlayerContext', () => {
  it('provides default state and methods', async () => {
    let ctxValue!: ReturnType<typeof usePlayer>;

    const container = document.createElement('div');
    document.body.appendChild(container);
    let root: ReturnType<typeof createRoot>;

    await act(async () => {
      root = createRoot(container);
      root.render(
        <PlayerProvider>
          <TestComponent
            onMount={(ctx) => {
              ctxValue = ctx;
            }}
          />
        </PlayerProvider>,
      );
    });

    expect(ctxValue).not.toBeNull();
    expect(ctxValue?.playerState.isReady).toBe(false);
    expect(ctxValue?.playerState.isPlaying).toBe(false);
    expect(typeof ctxValue?.play).toBe('function');
    expect(typeof ctxValue?.loadLocalFile).toBe('function');
    expect(typeof ctxValue?.loadYouTube).toBe('function');
    expect(typeof ctxValue?.loadHls).toBe('function');

    await act(async () => {
      root.unmount();
    });
    document.body.removeChild(container);
  });
});
