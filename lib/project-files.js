import {strToU8, zipSync} from 'fflate';
import {validPath} from './generation.js';

export function collectProjectFiles(saved, proposed) {
  return new Map([...saved, ...proposed].map(file => [file.path, file]));
}

export async function projectArchive(files, readFile) {
  if (files.size > 120) throw new Error('A ZIP can include up to 120 files.');
  const paths = [...files.keys()];
  const entries = Object.create(null);
  let total = 0;
  for (let index = 0; index < paths.length; index += 8) {
    const batch = await Promise.all(paths.slice(index, index + 8).map(async path => {
      if (!validPath(path)) throw new Error('The project contains an invalid file path.');
      const content = await readFile(path);
      if (typeof content !== 'string') throw new Error('Could not read ' + path + '.');
      return [path, strToU8(content)];
    }));
    for (const [path, bytes] of batch) {
      total += bytes.byteLength;
      if (total > 12 * 1024 * 1024) throw new Error('Project ZIPs are limited to 12 MB of source files.');
      entries[path] = bytes;
    }
  }
  return zipSync(entries, {level: 1});
}
