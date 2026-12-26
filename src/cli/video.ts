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
    (async () => {
      for (const frame of frames) if (!child.stdin.write(flat(frame))) await new Promise(r => child.stdin.once('drain', r));
      child.stdin.end();
    })().catch(fail);
  });
}
