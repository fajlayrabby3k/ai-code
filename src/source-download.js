const directExtensions = /\.(?:pdf|csv|txt|json|xml|docx?|xlsx?|pptx?|odt|ods|epub|zip|gz|tar|7z|png|jpe?g|webp|gif|avif|mp3|mp4|webm|wav)$/i;
const fileLimit = 20 * 1024 * 1024;

export function directFileName(address) {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password ||
        !/[a-z]\.[a-z]/i.test(url.hostname) ||
        /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(url.hostname)) return null;
    const name = decodeURIComponent(url.pathname.split('/').at(-1));
    return name.length <= 180 && !/[\x00-\x1f/\\]/.test(name) && directExtensions.test(name) ? name : null;
  } catch {
    return null;
  }
}

export async function fetchSourceFile(address, fetcher = fetch) {
  if (!directFileName(address)) throw new Error('A direct public file link is required.');
  const response = await fetcher(address, {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    mode: 'cors', signal: AbortSignal.timeout(12_000)
  }).catch(() => null);
  if (!response?.ok || !response.body || /html/i.test(response.headers.get('Content-Type') ?? '')) {
    throw new Error('Direct download is unavailable. Open the source and download from its website.');
  }
  const tooLarge = 'This file exceeds the 20 MB in-app limit. Open the source to download it.';
  if (Number(response.headers.get('Content-Length')) > fileLimit) {
    await response.body.cancel();
    throw new Error(tooLarge);
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) return new Blob(chunks, {type: 'application/octet-stream'});
    size += value.length;
    if (size > fileLimit) {
      await reader.cancel();
      throw new Error(tooLarge);
    }
    chunks.push(value);
  }
}

export function searchReport(answer, sources) {
  return [answer, 'Sources', ...sources.map((source, index) =>
    [`${index + 1}. ${source.title}`, source.url, source.downloadUrl, source.snippet].filter(Boolean).join('\n'))].join('\n\n') + '\n';
}

export function saveDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
