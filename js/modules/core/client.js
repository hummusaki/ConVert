import { FFmpeg } from '../../../ffmpeg/esm/index.js';
import { toBlobURL } from '../../../ffmpeg/util/dist/esm/index.js';

export async function loadFFmpeg(statusElement) {
    if (window.crossOriginIsolated) {
        const ffmpeg = new FFmpeg();
        if (statusElement) statusElement.textContent = "Loading multithreaded engine...";
        const baseURL = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core-mt@0.12.6/dist/esm';
        try {
            await ffmpeg.load({
                coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
                wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
                workerURL: await toBlobURL(`${baseURL}/ffmpeg-core.worker.js`, 'text/javascript'),
            });
            return ffmpeg;
        } catch {
            ffmpeg.terminate();
        }
    }

    if (statusElement) statusElement.textContent = "Loading engine...";
    const ffmpeg = new FFmpeg();
    await ffmpeg.load({
        coreURL: new URL('../../../ffmpeg/esm/ffmpeg-core.js', import.meta.url).href,
    });
    return ffmpeg;
}
