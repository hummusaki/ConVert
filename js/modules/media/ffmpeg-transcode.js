import { AUDIO_OUTPUTS } from './audio-formats.js';

export async function transcode(ffmpeg, file, format) {
    const extension = file.name.match(/\.[a-z0-9]+$/i)?.[0] ?? '';
    const inputName = `input${extension}`;
    const audio = AUDIO_OUTPUTS[format];
    const outputName = `output.${audio?.extension ?? format}`;
    const args = ['-i', inputName];

    if (audio) {
        // Select the primary audio stream and omit any embedded cover art.
        args.push('-map', '0:a:0', '-c:a', audio.codec, ...(audio.options ?? []));
        if (audio.muxer) args.push('-f', audio.muxer);
    } else if (['mp4', 'webm', 'avi', 'mov', 'mkv'].includes(format)) {
        args.push('-preset', 'ultrafast');
    }
    args.push(outputName);

    try {
        await ffmpeg.writeFile(inputName, new Uint8Array(await file.arrayBuffer()));
        const exitCode = await ffmpeg.exec(args);
        if (exitCode !== 0) {
            throw new Error(`Could not convert to ${audio?.label ?? format.toUpperCase()}. Check that the file is readable and supported.`);
        }
        const data = await ffmpeg.readFile(outputName);
        return new Blob([data], { type: audio?.mime });
    } finally {
        // Failed conversions can leave partial outputs in the shared virtual filesystem.
        await Promise.allSettled([ffmpeg.deleteFile(inputName), ffmpeg.deleteFile(outputName)]);
    }
}
