/**
 * Deterministic video frame rendering for Remotion, Hyperframes, Motion Canvas,
 * Puppeteer, and FFmpeg using `asciify-engine/video` (v5.4.0).
 *
 * - `enableVideoRenderMode()` enables SwiftShader/Lambda WebGL2 + `preserveDrawingBuffer`
 *   + 1.0× locked resolution (zero adaptive degradation).
 * - `createVideoBackground()` exposes `renderFrame(frameIndex)` (0-based frame index)
 *   and `seek(seconds)` (seconds).
 */
import {
  createDeterministicClock,
  createVideoBackground,
  enableVideoRenderMode,
  preloadBackground,
  renderVideoFrameSequence,
  type VideoFrameSequenceResult,
} from 'asciify-engine/video';

export interface RenderSequenceOptions {
  container: HTMLElement;
  presetName?: string;
  fps?: number;
  frames?: number;
  seed?: number;
  onPngFrame: (frame: number, pngDataUrl: string, timeSeconds: number) => void | Promise<void>;
  signal?: AbortSignal;
}

export async function renderDeterministicHeroVideo(
  options: RenderSequenceOptions,
): Promise<VideoFrameSequenceResult> {
  const {
    container,
    presetName = 'shaderArcs',
    fps = 30,
    frames = 90,
    seed = 42,
    onPngFrame,
    signal,
  } = options;

  // 1. Configure headless / Lambda WebGL2 capture mode once at startup.
  enableVideoRenderMode();

  // 2. Preload preset so Frame 0 mounts synchronously with zero blank flash.
  const preset = await preloadBackground(presetName);

  // 3. Pure deterministic clock helper (useful for syncing audio or companion UI).
  const clock = createDeterministicClock({ fps, durationInFrames: frames, seed });

  const videoBg = createVideoBackground(container, preset, {
    fps,
    seed,
    finish: 'hybrid',
    palette: 'thermal-violet',
    hover: false,
    click: false,
  });

  try {
    // Spot-check frame 0 synchronously before starting the sequence:
    videoBg.renderFrame(0);

    return await renderVideoFrameSequence({
      frames,
      fps,
      target: videoBg,
      signal,
      onFrame: async ({ frame, toDataUrl }) => {
        await onPngFrame(frame, toDataUrl('image/png'), clock.timeAt(frame));
      },
    });
  } finally {
    videoBg.destroy();
  }
}
