export const AUDIO_OUTPUTS = {
    mp3:  { mime: 'audio/mpeg', codec: 'libmp3lame' },
    wav:  { mime: 'audio/wav', codec: 'pcm_s16le' },
    flac: { mime: 'audio/flac', codec: 'flac' },
    ogg:  { mime: 'audio/ogg', codec: 'libvorbis' },
    aac:  { mime: 'audio/aac', codec: 'aac', muxer: 'adts' },
    m4a:  { mime: 'audio/mp4', codec: 'aac', muxer: 'ipod' },
    opus: { mime: 'audio/ogg', codec: 'opus', options: ['-strict', 'experimental'] },
    aiff: { mime: 'audio/aiff', codec: 'pcm_s16be' },
    alac: { mime: 'audio/mp4', codec: 'alac', muxer: 'ipod', extension: 'm4a', label: 'ALAC (.m4a)' },
    wma:  { mime: 'audio/x-ms-wma', codec: 'wmav2', muxer: 'asf', options: ['-ac', '2', '-ar', '44100'] },
    caf:  { mime: 'audio/x-caf', codec: 'pcm_s16le' },
    ac3:  { mime: 'audio/ac3', codec: 'ac3' },
    au:   { mime: 'audio/basic', codec: 'pcm_s16be' },
    mka:  { mime: 'audio/x-matroska', codec: 'flac', muxer: 'matroska' },
    wv:   { mime: 'audio/wavpack', codec: 'wavpack', label: 'WavPack (.wv)' },
    tta:  { mime: 'audio/x-tta', codec: 'tta' },
    mp2:  { mime: 'audio/mpeg', codec: 'mp2' },
};

const AUDIO_INPUTS = new Set([
    ...Object.keys(AUDIO_OUTPUTS),
    'aif', 'aifc', 'ape', 'dts', 'eac3', 'm4b', 'mid', 'midi', 'mpa', 'mpc',
    'oga', 'snd', 'spx', 'w64', 'weba',
]);

const AUDIO_ALIASES = {
    aif: 'aiff', aifc: 'aiff', m4b: 'm4a', mpa: 'mp2', oga: 'ogg', snd: 'au',
};

const AUDIO_MIME_FORMATS = new Map([
    ...Object.entries(AUDIO_OUTPUTS)
        .filter(([format]) => !['alac', 'opus', 'mp2'].includes(format))
        .map(([format, { mime }]) => [mime, format]),
    ['audio/x-wav', 'wav'], ['audio/vnd.wave', 'wav'], ['audio/x-flac', 'flac'],
    ['audio/x-aiff', 'aiff'], ['audio/x-m4a', 'm4a'], ['audio/opus', 'opus'],
]);

export function isAudio(file, extension) {
    return AUDIO_INPUTS.has(extension) ||
        file.type.startsWith('audio/') ||
        file.type === 'application/ogg';
}

export function getAudioFormats(file, extension, isBatch) {
    const sourceFormat = AUDIO_INPUTS.has(extension)
        ? AUDIO_ALIASES[extension] ?? extension
        : AUDIO_MIME_FORMATS.get(file.type);
    return Object.keys(AUDIO_OUTPUTS).filter(format => isBatch || format !== sourceFormat);
}
