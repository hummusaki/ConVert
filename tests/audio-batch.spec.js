import { test, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

function makeWav() {
  const sampleRate = 44100;
  const frames = 4410;
  const channels = 2;
  const dataBytes = frames * channels * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * channels * 2, 28);
  wav.writeUInt16LE(channels * 2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataBytes, 40);
  for (let frame = 0; frame < frames; frame++) {
    const sample = Math.round(1000 * Math.sin(frame * 440 * 2 * Math.PI / sampleRate));
    wav.writeInt16LE(sample, 44 + frame * 4);
    wav.writeInt16LE(sample, 46 + frame * 4);
  }
  return wav;
}

async function downloadResult(page, filename) {
  const pending = page.waitForEvent('download');
  await page.locator('#download-btn').click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe(filename);
  return readFile(await download.path());
}

async function zipEntries(page, zip) {
  return page.evaluate(async base64 => {
    const archive = await window.JSZip.loadAsync(base64, { base64: true });
    return Promise.all(Object.values(archive.files)
      .filter(entry => !entry.dir)
      .map(async entry => [entry.name, String.fromCharCode(...(await entry.async('uint8array')).subarray(0, 4))]));
  }, zip.toString('base64'));
}

test('converts audio with a generic MIME type to ALAC and then Opus', async ({ page }) => {
  await page.goto('http://localhost:3000');
  const input = page.locator('#file-input');
  const format = page.locator('#format-select');
  const convert = page.locator('#run-convert-btn');
  const status = page.locator('#status-text');

  await input.setInputFiles({ name: 'tone.WAV', mimeType: 'application/octet-stream', buffer: makeWav() });
  await format.selectOption('alac');
  await convert.click();
  await expect(status).toHaveText('Done!', { timeout: 30000 });
  const alac = await downloadResult(page, 'tone.m4a');
  expect(alac.includes(Buffer.from('alac'))).toBe(true);

  await input.setInputFiles({ name: 'tone.m4a', mimeType: 'application/octet-stream', buffer: alac });
  await format.selectOption('opus');
  await convert.click();
  await expect(status).toHaveText('Done!', { timeout: 30000 });
  const opus = await downloadResult(page, 'tone.opus');
  expect(opus.subarray(0, 4).toString()).toBe('OggS');
  expect(opus.includes(Buffer.from('OpusHead'))).toBe(true);
});

test('converts a folder, preserving paths and continuing after failed files', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('songs');
  await mkdir(path.join(folder, 'album'), { recursive: true });
  const wav = makeWav();
  await Promise.all([
    writeFile(path.join(folder, 'tone.wav'), wav),
    writeFile(path.join(folder, 'album', 'tone.wav'), wav),
    writeFile(path.join(folder, 'album', 'broken.wav'), 'invalid audio data'),
    writeFile(path.join(folder, 'notes.txt'), 'album notes'),
    writeFile(path.join(folder, 'cover.dat'), 'unsupported data'),
  ]);

  await page.goto('http://localhost:3000');
  await page.getByRole('button', { name: 'Choose files or folder' }).click();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Choose folder', exact: true })).toBeFocused();
  const folderPicker = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await folderPicker).setFiles(folder);
  await expect(page.locator('#picker-options')).toBeHidden();
  await expect(page.locator('#file-info-text')).toHaveText('5 files selected');
  await page.locator('#format-select').selectOption('flac');
  await expect(page.locator('#status-text')).toHaveText('2 files will be skipped.');
  await page.getByRole('button', { name: 'Convert batch' }).click();
  await expect(page.locator('#status-text')).toHaveText('Converted 2 of 3 · 1 failed · 2 skipped', { timeout: 30000 });
  await page.getByText('File details').click();
  await expect(page.locator('#conversion-issue-list')).toContainText('album/broken.wav');
  await expect(page.locator('#conversion-issue-list')).toContainText('cover.dat');
  await expect(page.locator('#conversion-issue-list')).toContainText('notes.txt · Cannot convert to FLAC');

  const zip = await downloadResult(page, 'converted-files.zip');
  const entries = await zipEntries(page, zip);
  expect(entries.sort()).toEqual([['songs/album/tone.flac', 'fLaC'], ['songs/tone.flac', 'fLaC']]);
});

test('converts multiple selected files and keeps duplicate output names distinct', async ({ page }) => {
  await page.goto('http://localhost:3000');
  const wav = makeWav();
  const picker = page.getByRole('button', { name: 'Choose files or folder' });
  const chooseFiles = page.getByRole('button', { name: 'Choose files', exact: true });
  await picker.press('Enter');
  await expect(chooseFiles).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('button', { name: 'Choose folder', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(chooseFiles).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#picker-options')).toBeHidden();
  await expect(picker).toBeFocused();
  await picker.press('Enter');
  const filePicker = page.waitForEvent('filechooser');
  await page.keyboard.press('Enter');
  await (await filePicker).setFiles(['tone.wav', 'tone.WAV'].map(name => ({
    name, mimeType: 'application/octet-stream', buffer: wav,
  })));
  await page.locator('#format-select').selectOption('wav');
  await page.getByRole('button', { name: 'Convert batch' }).click();
  await expect(page.locator('#status-text')).toHaveText('Converted 2 of 2', { timeout: 30000 });

  const entries = await zipEntries(page, await downloadResult(page, 'converted-files.zip'));
  expect(entries.sort()).toEqual([['tone (2).wav', 'RIFF'], ['tone.wav', 'RIFF']]);
});

test('accepts a dropped file and folder and preserves nested paths in the ZIP', async ({ page }, testInfo) => {
  const folder = testInfo.outputPath('songs');
  const file = testInfo.outputPath('loose.wav');
  await mkdir(path.join(folder, 'album'), { recursive: true });
  await Promise.all([
    writeFile(file, makeWav()),
    writeFile(path.join(folder, 'album', 'tone.wav'), makeWav()),
  ]);

  await page.goto('http://localhost:3000');
  const zone = page.locator('#drop-zone');
  const box = await zone.boundingBox();
  const cdp = await page.context().newCDPSession(page);
  const drag = {
    x: box.x + 10,
    y: box.y + 10,
    data: { items: [], files: [file, folder], dragOperationsMask: 1 },
  };
  await cdp.send('Input.dispatchDragEvent', { ...drag, type: 'dragEnter' });
  await cdp.send('Input.dispatchDragEvent', { ...drag, type: 'dragOver' });
  await expect(zone).toHaveClass(/is-dragging/);
  await cdp.send('Input.dispatchDragEvent', { ...drag, type: 'drop' });
  await expect(zone).not.toHaveClass(/is-dragging/);

  await expect(page.locator('#file-info-text')).toHaveText('2 files selected');
  await page.locator('#format-select').selectOption('flac');
  await page.getByRole('button', { name: 'Convert batch' }).click();
  await expect(page.locator('#status-text')).toHaveText('Converted 2 of 2', { timeout: 30000 });

  const entries = await zipEntries(page, await downloadResult(page, 'converted-files.zip'));
  expect(entries.sort()).toEqual([['loose.flac', 'fLaC'], ['songs/album/tone.flac', 'fLaC']]);
});
