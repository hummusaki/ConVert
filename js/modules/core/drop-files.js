async function collectEntry(entry, parentPath, files) {
    const path = parentPath + entry.name;
    if (entry.isFile) {
        const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
        files.push({ file, path });
    } else if (entry.isDirectory) {
        const reader = entry.createReader();
        // Some browsers return directory entries in multiple batches.
        while (true) {
            const children = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
            if (!children.length) break;
            for (const child of children) {
                await collectEntry(child, path + '/', files);
            }
        }
    }
}

export async function readDroppedFiles(dataTransfer) {
    // Capture the roots synchronously while the browser exposes the drop data.
    const roots = Array.from(dataTransfer.items)
        .filter(item => item.kind === 'file')
        .map(item => item.webkitGetAsEntry?.() ?? item.getAsFile())
        .filter(Boolean);
    if (!roots.length) roots.push(...dataTransfer.files);

    const files = [];
    for (const root of roots) {
        if (root instanceof File) {
            files.push({ file: root, path: root.name });
        } else {
            await collectEntry(root, '', files);
        }
    }
    return { files, includesFolder: roots.some(root => root.isDirectory) };
}
