const perFile = 4400;
const totalLimit = 11_000;
const maxFiles = 5;
const sourcePath = /\.(?:html?|css|[cm]?js|jsx|tsx?|py|php|json|md|sql|toml|ya?ml)$/i;
const sensitivePath = /(?:^|\/)(?:\.env[^/]*|[^/]*(?:credential|secret|private.key)[^/]*|(?:package-lock|composer-lock)\.json|[^/]+\.lock)(?:\/|$)/i;

function relatedPaths(path, content, available) {
  const links = content.matchAll(/\b(?:href|src)\s*=\s*["']([^"']+)["']|(?:\bfrom\s+|@import\s+)["']([^"']+)["']/g);
  return [...links].flatMap(match => {
    const name = match[1] ?? match[2];
    if (/^(?:[\w+.-]+:|\/\/|#)|[\\]/.test(name)) return [];
    try {
      const url = new URL(name, 'https://project.invalid/' + path.split('/').map(encodeURIComponent).join('/'));
      const relative = decodeURIComponent(url.pathname.slice(1));
      return [relative, relative + '.js', relative + '.jsx', relative + '.ts', relative + '.tsx']
        .filter(candidate => available.has(candidate));
    } catch {
      return [];
    }
  });
}

export async function loadProjectContext(files, selectedPath, prompt, readFile) {
  const eligible = files.filter(file => sourcePath.test(file.path) && !sensitivePath.test(file.path));
  const available = new Map(eligible.map(file => [file.path, file]));
  const request = prompt.toLowerCase();
  const terms = new Set(request.match(/[\p{L}\p{N}_-]+/gu) ?? []);
  const rank = path => {
    const lower = path.toLowerCase();
    const name = lower.split('/').at(-1);
    const ext = name.split('.').at(-1);
    if (path === selectedPath) return 100;
    if (request.includes(lower) || request.includes(name)) return 60;
    if (terms.has(ext)) return 30;
    if (lower === 'index.html' || /(?:^|\/)(?:readme\.md|app\.(?:js|tsx|py))$/.test(lower)) return 20;
    return 0;
  };
  const queue = [...available.keys()].sort((a, b) => rank(b) - rank(a));
  const seen = new Set();
  let remaining = totalLimit;
  const result = [];
  for (let index = 0; index < queue.length; index++) {
    const path = queue[index];
    if (seen.has(path)) continue;
    if (result.length >= maxFiles || seen.size >= 9 || remaining <= 0) break;
    seen.add(path);
    const file = available.get(path);
    const content = await readFile(file);
    if (typeof content !== 'string' || content.length > Math.min(perFile, remaining) ||
        /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/.test(content)) continue;
    result.push({path, content, version: file.version});
    remaining -= content.length;
    const related = relatedPaths(path, content, available).filter(item => !seen.has(item));
    queue.splice(index + 1, 0, ...new Set(related));
  }
  return result;
}
