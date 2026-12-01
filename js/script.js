import { triggerDownload, toggleContrast, setInitialContrast } from './modules/core/utils.js';
import { convertImageFile } from './modules/images/image-convert.js';
import { AUDIO_OUTPUTS, getAudioFormats, isAudio } from './modules/media/audio-formats.js';
import { createBatchArchive, replaceExtension } from './modules/core/batch.js';
import { readDroppedFiles } from './modules/core/drop-files.js';
import { transcode } from './modules/media/ffmpeg-transcode.js';
import { loadFFmpeg } from './modules/core/client.js';
import { convertDocumentFile } from './modules/documents/document-convert.js';
import { convertMagickFile } from './modules/images/magick-convert.js';
import { convertArchiveFile } from './modules/archives/archive-convert.js';
import { convertMidiFile } from './modules/media/midi-convert.js';

// CONFIG
const SUPPORTED_FORMATS = {
    // __ IMAGES __
    'image/png': ['JPG', 'WEBP', 'PDF', 'ICO'],
    'image/jpeg': ['PNG', 'WEBP', 'PDF', 'ICO'],
    'image/webp': ['PNG', 'JPG', 'PDF', 'ICO'],
    'image/bmp': ['PNG', 'JPG', 'WEBP', 'PDF'],
    'image/gif': ['PNG', 'JPG', 'WEBP', 'PDF', 'MP4'],
    'image/x-icon': ['PNG', 'JPG', 'WEBP'],
    'image/vnd.microsoft.icon': ['PNG', 'JPG', 'WEBP'],
    'image/svg+xml': ['PNG', 'JPG', 'WEBP'],
    'application/postscript': ['PNG', 'JPG', 'WEBP'], // EPS
    'image/tiff': ['PNG', 'JPG', 'WEBP'],
    'image/x-canon-cr2': ['PNG', 'JPG', 'WEBP'],
    'image/x-adobe-dng': ['PNG', 'JPG', 'WEBP'],
    'image/x-nikon-nef': ['PNG', 'JPG', 'WEBP'],
    'application/pdf': ['PNG', 'JPG', 'WEBP', 'TXT'],

    // __ TEXT & DOCS __
    'text/plain': ['PDF', 'PNG', 'JPG'],
    'text/csv': ['PDF', 'HTML'],
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['PDF', 'HTML'], // DOCX
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['CSV', 'PDF', 'HTML'], // XLSX

    // __ VIDEO __
    'video/mp4': ['MP3', 'GIF', 'AVI', 'MOV', 'MKV', 'WEBM', 'FLAC', 'WAV'],
    'video/quicktime': ['MP4', 'MP3', 'GIF', 'AVI', 'MKV', 'WEBM'],
    'video/webm': ['MP4', 'MP3', 'GIF', 'AVI', 'MKV', 'MOV'],
    'video/x-msvideo': ['MP4', 'MP3', 'GIF', 'WEBM', 'MOV', 'MKV'],
    'video/x-matroska': ['MP4', 'MP3', 'GIF', 'AVI', 'MOV', 'WEBM'],
    'video/x-ms-wmv': ['MP4', 'MP3', 'GIF', 'AVI', 'MOV', 'MKV', 'WEBM'],
    'video/x-m4v': ['MP4', 'MP3', 'GIF', 'AVI', 'MOV', 'MKV', 'WEBM'],

    // __ ARCHIVES __
    'application/zip': ['TAR'],
    'application/x-rar-compressed': ['ZIP', 'TAR'],
    'application/x-7z-compressed': ['ZIP', 'TAR'],
    'application/x-tar': ['ZIP'],
    'application/gzip': ['ZIP', 'TAR'],
};

const FALLBACK_EXTENSIONS = {
    'mkv':  ['MP4', 'AVI', 'MP3'],
    'wmv':  ['MP4', 'AVI', 'MP3'],
    'm4v':  ['MP4', 'AVI', 'MP3'],
    'gif':  ['PNG', 'JPG', 'MP4'],
    'ico':  ['PNG', 'JPG'],
    'txt':  ['PDF', 'PNG', 'JPG'],
    'docx': ['PDF', 'HTML'],
    'xlsx': ['CSV', 'PDF', 'HTML'],
    'csv':  ['PDF', 'HTML'],
    'svg':  ['PNG', 'JPG', 'WEBP'],
    'eps':  ['PNG', 'JPG', 'WEBP'],
    'tiff': ['PNG', 'JPG', 'WEBP'],
    'cr2':  ['PNG', 'JPG', 'WEBP'],
    'dng':  ['PNG', 'JPG', 'WEBP'],
    'nef':  ['PNG', 'JPG', 'WEBP'],
    'rar':  ['ZIP', 'TAR'],
    '7z':   ['ZIP', 'TAR'],
    'tar':  ['ZIP'],
    'gz':   ['ZIP', 'TAR'],
};

const VIDEO_TYPES = {
    mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', avi: 'video/x-msvideo',
    mkv: 'video/x-matroska', wmv: 'video/x-ms-wmv', m4v: 'video/x-m4v',
};
const VIDEO_OUTPUTS = ['mp4', 'webm', 'avi', 'mov', 'mkv'];

let selection = [];
let isBatch = false;
let convertedResult = null;
let ffmpegPromise;
let converting = false;
let readingDrop = false;

const fileInput = document.getElementById('file-input');
const folderInput = document.getElementById('folder-input');
const pickerButton = document.getElementById('choose-input-btn');
const pickerOptions = document.getElementById('picker-options');
const chooseFilesButton = document.getElementById('choose-files-btn');
const chooseFolderButton = document.getElementById('choose-folder-btn');
const dropZone = document.getElementById('drop-zone');
const dropStatus = document.getElementById('drop-status');
const formatSelect = document.getElementById('format-select');
const sidebar = document.getElementById('options-sidebar');
const fileInfoText = document.getElementById('file-info-text');
const statusText = document.getElementById('status-text');
const issues = document.getElementById('conversion-issues');
const issueList = document.getElementById('conversion-issue-list');
const convertBtn = document.getElementById('run-convert-btn');
const downloadBtn = document.getElementById('download-btn');
const downloadLabel = document.getElementById('download-label');

setInitialContrast();
document.getElementById('theme-toggle').addEventListener('click', toggleContrast);
chooseFilesButton.addEventListener('click', () => openPicker(fileInput));
chooseFolderButton.addEventListener('click', () => openPicker(folderInput));
pickerOptions.addEventListener('keydown', event => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const nextOption = event.target === chooseFilesButton ? chooseFolderButton : chooseFilesButton;
    nextOption.focus();
});
fileInput.addEventListener('change', handleFileSelect);
folderInput.addEventListener('change', handleFileSelect);
window.addEventListener('dragover', event => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    const active = dropZone.contains(event.target) && !converting && !readingDrop;
    event.dataTransfer.dropEffect = active ? 'copy' : 'none';
    dropZone.classList.toggle('is-dragging', active);
});
dropZone.addEventListener('dragleave', event => {
    if (!dropZone.contains(event.relatedTarget)) dropZone.classList.remove('is-dragging');
});
window.addEventListener('drop', handleDrop);
formatSelect.addEventListener('change', () => {
    clearDownload();
    showSelectionStatus();
    convertBtn.disabled = !formatSelect.value;
});
convertBtn.addEventListener('click', handleConvertClick);
downloadBtn.addEventListener('click', () => {
    if (convertedResult) triggerDownload(convertedResult.data, convertedResult.fileName);
});

function openPicker(input) {
    pickerOptions.hidePopover();
    input.click();
}

function getFormats(file, extension, isBatch) {
    if (isAudio(file, extension)) return getAudioFormats(file, extension, isBatch);

    if (file.type.startsWith('video/') || Object.hasOwn(VIDEO_TYPES, extension)) {
        const formats = SUPPORTED_FORMATS[file.type] ?? SUPPORTED_FORMATS[VIDEO_TYPES[extension]]
            ?? ['MP4', 'GIF', 'AVI'];
        return [...new Set([...formats.map(format => format.toLowerCase()), ...Object.keys(AUDIO_OUTPUTS)])];
    }

    const fallback = Object.hasOwn(FALLBACK_EXTENSIONS, extension) ? FALLBACK_EXTENSIONS[extension] : undefined;
    const formats = SUPPORTED_FORMATS[file.type] ?? fallback
        ?? (file.type.startsWith('image/') ? ['PNG', 'JPG', 'PDF'] : []);
    return formats.map(format => format.toLowerCase());
}

function handleFileSelect(event) {
    const files = Array.from(event.target.files, file => ({
        file, path: file.webkitRelativePath || file.name,
    }));
    event.target.value = '';
    if (!files.length || converting || readingDrop) return;

    dropStatus.textContent = '';
    setSelection(files, event.target === folderInput);
}

async function handleDrop(event) {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    dropZone.classList.remove('is-dragging');
    if (!dropZone.contains(event.target) || converting || readingDrop) return;

    readingDrop = true;
    pickerOptions.hidePopover();
    pickerButton.disabled = formatSelect.disabled = convertBtn.disabled = true;
    dropStatus.textContent = 'Reading dropped files…';
    try {
        const { files, includesFolder } = await readDroppedFiles(event.dataTransfer);
        if (files.length) {
            dropStatus.textContent = '';
            setSelection(files, includesFolder);
        } else {
            dropStatus.textContent = 'No files found in the drop.';
        }
    } catch (error) {
        console.error(error);
        dropStatus.textContent = 'Could not read the drop. Try choosing the files or folder.';
    } finally {
        readingDrop = false;
        pickerButton.disabled = false;
        formatSelect.disabled = formatSelect.options.length < 2;
        convertBtn.disabled = !formatSelect.value;
    }
}

function setSelection(files, includesFolder) {
    isBatch = includesFolder || files.length > 1;
    selection = files.map(({ file, path }) => {
        const extension = file.name.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? '';
        return { file, path, extension, formats: getFormats(file, extension, isBatch) };
    });

    const availableFormats = new Set(selection.flatMap(item => item.formats));

    clearDownload();
    formatSelect.replaceChildren(new Option('Select format', '', true, true));
    formatSelect.options[0].disabled = true;
    for (const format of availableFormats) {
        formatSelect.add(new Option(AUDIO_OUTPUTS[format]?.label ?? format.toUpperCase(), format));
    }

    fileInfoText.textContent = isBatch
        ? `${files.length} ${files.length === 1 ? 'file' : 'files'} selected`
        : `${files[0].file.name} (${(files[0].file.size / (1024 * 1024)).toFixed(2)} MB)`;
    fileInfoText.title = fileInfoText.textContent;
    sidebar.classList.add('active');
    sidebar.inert = false;
    convertBtn.textContent = isBatch ? 'Convert batch' : 'Convert';
    downloadLabel.textContent = isBatch ? 'Download ZIP' : 'Download';
    convertBtn.disabled = true;
    formatSelect.disabled = availableFormats.size === 0;
    showSelectionStatus();
}

function showSelectionStatus() {
    const outputFormat = formatSelect.value;
    const skipped = getSkippedMessages(outputFormat);
    if (skipped.length === selection.length) {
        statusText.textContent = 'No supported files selected.';
    } else {
        statusText.textContent = skipped.length
            ? `${skipped.length} ${skipped.length === 1 ? 'file' : 'files'} will be skipped.`
            : '';
    }
    showIssues(skipped);
}

function getSkippedMessages(outputFormat) {
    const target = AUDIO_OUTPUTS[outputFormat]?.label ?? outputFormat.toUpperCase();
    return selection.filter(item => !item.formats.length || (outputFormat && !item.formats.includes(outputFormat)))
        .map(({ path, formats }) =>
            `${path} · ${formats.length ? `Cannot convert to ${target}` : 'Unsupported file type'}`);
}

function showIssues(messages) {
    issues.hidden = messages.length === 0;
    issues.open = false;
    const items = document.createDocumentFragment();
    for (const message of messages) {
        const item = document.createElement('li');
        item.textContent = message;
        items.appendChild(item);
    }
    issueList.replaceChildren(items);
}

function clearDownload() {
    convertedResult = null;
    downloadBtn.disabled = true;
    downloadBtn.classList.add('disabled');
}

function getFFmpeg() {
    ffmpegPromise ??= loadFFmpeg()
        .then(ffmpeg => {
            ffmpeg.on('progress', ({ progress }) => {
                if (converting && !isBatch && Number.isFinite(progress)) {
                    const percent = Math.round(Math.max(0, Math.min(1, progress)) * 100);
                    statusText.textContent = `Converting · ${percent}%`;
                }
            });
            return ffmpeg;
        })
        .catch(error => {
            ffmpegPromise = null;
            throw error;
        });
    return ffmpegPromise;
}

async function convertFile({ file, extension }, outputFormat) {
    const inputType = file.type;
    let data;
    let outputExtension = AUDIO_OUTPUTS[outputFormat]?.extension ?? outputFormat;

    if (['docx', 'xlsx', 'csv'].includes(extension)) {
        data = await convertDocumentFile(await file.arrayBuffer(), inputType, outputFormat, file.name);
    } else if (['zip', 'rar', '7z', 'tar', 'gz'].includes(extension)) {
        data = await convertArchiveFile(file, outputFormat);
    } else if (['eps', 'tiff', 'cr2', 'dng', 'nef'].includes(extension)) {
        data = await convertMagickFile(await file.arrayBuffer(), inputType, outputFormat);
    } else if (['midi', 'mid'].includes(extension) || ['audio/midi', 'audio/x-midi'].includes(inputType)) {
        const wav = await convertMidiFile(await file.arrayBuffer());
        data = outputFormat === 'wav'
            ? wav
            : await transcode(await getFFmpeg(), new File([wav], 'midi.wav'), outputFormat);
    } else if (!isAudio(file, extension) && !VIDEO_OUTPUTS.includes(outputFormat) &&
        (inputType.startsWith('image/') || inputType === 'application/pdf' || inputType === 'text/plain')) {
        const fileData = inputType === 'text/plain' ? await file.text() : await file.arrayBuffer();
        data = await convertImageFile(fileData, inputType, outputFormat);
        if (data?.type === 'application/zip') outputExtension = 'zip';
    } else {
        data = await transcode(await getFFmpeg(), file, outputFormat);
    }

    if (!data) throw new Error('Conversion returned no data.');
    return { data, extension: outputExtension };
}

async function handleConvertClick() {
    const outputFormat = formatSelect.value;
    if (converting || readingDrop || !outputFormat) return;

    const eligible = selection.filter(item => item.formats.includes(outputFormat));
    const messages = getSkippedMessages(outputFormat);
    const skipped = messages.length;
    let completed = 0;

    converting = true;
    clearDownload();
    pickerOptions.hidePopover();
    pickerButton.disabled = formatSelect.disabled = convertBtn.disabled = true;
    try {
        const archive = isBatch ? createBatchArchive(eligible.map(({ path }) => path)) : null;
        for (const [index, item] of eligible.entries()) {
            statusText.textContent = isBatch
                ? `Converting ${index + 1} of ${eligible.length} · ${item.file.name}`
                : 'Processing...';
            try {
                const { data, extension } = await convertFile(item, outputFormat);
                if (archive) {
                    await archive.add(item.path, data, extension);
                } else {
                    convertedResult = { data, fileName: replaceExtension(item.file.name, extension) };
                }
                completed++;
            } catch (error) {
                if (!archive) throw error;
                messages.push(`${item.path} · ${error.message}`);
            }
        }

        if (archive && completed) {
            statusText.textContent = 'Preparing ZIP…';
            convertedResult = { data: await archive.download(), fileName: 'converted-files.zip' };
        }

        if (isBatch) {
            const summary = [`Converted ${completed} of ${eligible.length}`];
            if (completed < eligible.length) summary.push(`${eligible.length - completed} failed`);
            if (skipped) summary.push(`${skipped} skipped`);
            statusText.textContent = summary.join(' · ');
        } else {
            statusText.textContent = 'Done!';
        }
        if (convertedResult) {
            downloadBtn.disabled = false;
            downloadBtn.classList.remove('disabled');
        }
    } catch (error) {
        console.error(error);
        statusText.textContent = `Error: ${error.message}`;
    } finally {
        showIssues(messages);
        converting = false;
        pickerButton.disabled = formatSelect.disabled = convertBtn.disabled = false;
    }
}
