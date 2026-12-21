import { arrangeOcrLines } from '../domain/ocrText.ts';
import { framesDiffer, mergeFrameLines } from '../domain/frames.ts';
import { recognizeText } from './platform.ts';

export const MAX_MINUTES = 20;

const once = (target: EventTarget, done: string, fail = 'error', ms = 10000) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('The video took too long to respond.')), ms);
    target.addEventListener(done, () => { clearTimeout(timer); resolve(); }, { once: true });
    target.addEventListener(fail, () => { clearTimeout(timer); reject(new Error('This app cannot play that video. Try an MP4 (H.264) screen recording.')); }, { once: true });
  });

/** A video the page can play, plus a way to look at one moment of it. */
export async function openVideo(file: Blob) {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await once(video, 'loadeddata');
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
  if (!(video.duration > 0) || !Number.isFinite(video.duration)) {
    URL.revokeObjectURL(url);
    throw new Error('This app cannot read the length of that video.');
  }
  if (video.duration > MAX_MINUTES * 60) {
    URL.revokeObjectURL(url);
    throw new Error(`That video is longer than ${MAX_MINUTES} minutes.`);
  }
  return {
    video,
    duration: video.duration,
    async seek(seconds: number) {
      const seeked = once(video, 'seeked');
      video.currentTime = Math.min(seconds, video.duration - 0.05);
      await seeked;
    },
    close: () => URL.revokeObjectURL(url),
  };
}

function grey(video: HTMLVideoElement): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = 48;
  canvas.height = 48;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(video, 0, 0, 48, 48);
  const { data } = context.getImageData(0, 0, 48, 48);
  return Uint8Array.from({ length: 48 * 48 }, (_, i) => (data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2]) / 3);
}

async function framePng(video: HTMLVideoElement, maxSize = 2500): Promise<Uint8Array> {
  const scale = Math.min(1, maxSize / Math.max(video.videoWidth, video.videoHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext('2d')!;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Empty frame'))), 'image/png'));
  return new Uint8Array(await png.arrayBuffer());
}

/** Reads the text that appears on screen, looking at about one frame a second and skipping frames that did not change. */
export async function readScreenText(file: Blob, onProgress: (done: number, total: number) => void): Promise<string[]> {
  const opened = await openVideo(file);
  try {
    const step = Math.max(1, opened.duration / 90);
    const times: number[] = [];
    for (let t = 0.3; t < opened.duration; t += step) times.push(t);
    const frames: string[][] = [];
    let last: Uint8Array | null = null;
    for (const [index, time] of times.entries()) {
      onProgress(index, times.length);
      await opened.seek(time);
      const small = grey(opened.video);
      if (last && !framesDiffer(last, small)) continue;
      last = small;
      frames.push(arrangeOcrLines(await recognizeText(await framePng(opened.video))));
    }
    onProgress(times.length, times.length);
    return mergeFrameLines(frames);
  } finally {
    opened.close();
  }
}

/** The sound track as 16 kHz mono samples, or null when the video has none worth reading. */
export async function readAudio(file: Blob): Promise<Float32Array | null> {
  const data = await file.arrayBuffer();
  const context = new AudioContext();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(data);
  } catch {
    return null;
  } finally {
    context.close();
  }
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * 16000), 16000);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start();
  const samples = (await offline.startRendering()).getChannelData(0);
  return samples.some((v) => Math.abs(v) > 0.01) ? samples : null;
}
