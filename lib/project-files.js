export function collectProjectFiles(saved, proposed) {
  return new Map([...saved, ...proposed].map(file => [file.path, file]));
}
