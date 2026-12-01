export function replaceExtension(filename, newExtension) {
    const dot = filename.lastIndexOf('.');
    const stem = dot > 0 ? filename.slice(0, dot) : filename;
    return `${stem}.${newExtension}`;
}

export function createBatchArchive(paths) {
    if (!window.JSZip) throw new Error('The ZIP library failed to load. Reload the page and try again.');

    const zip = new window.JSZip();
    const usedPaths = new Set();

    for (const path of paths) {
        const parts = path.split('/');
        while (parts.length > 1) {
            parts.pop();
            usedPaths.add(parts.join('/').toLowerCase());
        }
    }

    return {
        async add(path, data, extension) {
            const directory = path.slice(0, path.lastIndexOf('/') + 1);
            const name = replaceExtension(path.slice(directory.length), extension);
            const stem = name.slice(0, -(extension.length + 1));
            let outputPath = directory + name;
            let suffix = 2;
            while (usedPaths.has(outputPath.toLowerCase())) {
                outputPath = `${directory}${stem} (${suffix++}).${extension}`;
            }
            zip.file(outputPath, await data.arrayBuffer());
            usedPaths.add(outputPath.toLowerCase());
        },
        download() {
            return zip.generateAsync({ type: 'blob' });
        },
    };
}
