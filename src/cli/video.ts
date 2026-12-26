import { spawn } from 'node:child_process';
import { CliError } from './args';
import type { Raster } from './raster';

/** Frames as an MP4 (H.264) or WebM (VP9) through ffmpeg. Node-only (CLI). */
export function encodeVideo(frames: Raster[], fps: number, file: string, format: 'mp4' | 'webm'): Promise<void> {
  const { width, height } = frames[0];
  const codec = format === 'mp4'
    ? ['-c:v', 'libx264', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', '-pix_fmt', 'yuv420p']
    : ['-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-pix_fmt', 'yuv420p'];
  const args = [
    '-y', '-v', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-framerate', String(fps), '-i', 'pipe:0', '-an',
    '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', ...codec, file,
  ];
  return new Promise((done, fail) => {
    let child;
    try { child = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'pipe'] }); }
    catch { fail(new CliError('Writing video needs ffmpeg on your PATH (https://ffmpeg.org/download.html).')); return; }
    let errors = '';
    child.stderr.on('data', chunk => { errors += chunk; });
    child.on('error', () => fail(new CliError('Writing video needs ffmpeg on your PATH (https://ffmpeg.org/download.html).')));
    child.on('close', code => (code === 0 ? done() : fail(new CliError(`ffmpeg could not write ${file}: ${errors.trim().split('\n').pop() ?? code}`))));
    // Transparent pixels over black: video has no alpha.
    const flat = (f: Raster) => {
      const d = Buffer.from(f.data);
      for (let i = 3; i < d.length; i += 4) if (d[i] < 255) { const a = d[i] / 255; d[i - 3] *= a; d[i - 2] *= a; d[i - 1] *= a; d[i] = 255; }
      return d;
    };
    let stdinClosed = false;
    child.stdin.on('error', (err: NodeJS.ErrnoException) => {
      stdinClosed = true;
      if (err?.code !== 'EPIPE' && err?.code !== 'ERR_STREAM_DESTROYED') fail(err);
    });
    child.stdin.on('close', () => { stdinClosed = true; });
    (async () => {
      for (const frame of frames) {
        if (stdinClosed || child.stdin.destroyed) break;
        if (!child.stdin.write(flat(frame))) {
          await new Promise<void>(resolve => {
            const finish = () => {
              child.stdin.off('drain', finish);
              child.stdin.off('close', finish);
              child.stdin.off('error', finish);
              resolve();
            };
            child.stdin.once('drain', finish);
            child.stdin.once('close', finish);
            child.stdin.once('error', finish);
          });
        }
      }
      if (!stdinClosed && !child.stdin.destroyed) child.stdin.end();
    })().catch(fail);
  });
}
