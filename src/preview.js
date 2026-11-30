const blockedElements = 'script, iframe, frame, frameset, object, embed, meta, base, template, noscript, svg, math, audio, video, source, track';
const allowedAttributes = new Set([
  'id', 'class', 'style', 'lang', 'dir', 'title', 'role', 'hidden', 'width', 'height', 'alt',
  'colspan', 'rowspan', 'open', 'type', 'value', 'placeholder', 'disabled', 'checked', 'selected',
  'multiple', 'name', 'for', 'min', 'max', 'step', 'rows', 'cols'
]);
const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'";

export function canPreview(path) {
  return /\.html?$/i.test(path);
}

function localStylesheet(page, href) {
  if (!href || /^(?:\w+:|\/\/)|[?#\\]/.test(href)) return null;
  const origin = 'https://preview.invalid';
  try {
    const url = new URL(href, origin + '/' + page.split('/').map(encodeURIComponent).join('/'));
    const path = decodeURIComponent(url.pathname.slice(1));
    return url.origin === origin && /\.css$/i.test(path) ? path : null;
  } catch {
    return null;
  }
}

export async function makePreview(page, readStylesheet) {
  const template = document.createElement('template');
  template.innerHTML = page.content;
  template.content.querySelectorAll(blockedElements).forEach(node => node.remove());
  const links = [...template.content.querySelectorAll('link')];
  const styles = new Map();
  await Promise.all(links.map(async link => {
    const path = link.relList.contains('stylesheet') && localStylesheet(page.path, link.getAttribute('href'));
    if (!path) return;
    if (!styles.has(path)) styles.set(path, readStylesheet(path));
    const css = await styles.get(path);
    if (typeof css !== 'string') return;
    const style = document.createElement('style');
    style.textContent = css;
    if (link.media) style.media = link.media;
    link.replaceWith(style);
  }));
  links.forEach(link => link.remove());

  for (const node of template.content.querySelectorAll('*')) {
    for (const attribute of [...node.attributes]) {
      const {name, value} = attribute;
      const inlineImage = name === 'src' && node.localName === 'img' &&
        /^data:image\/(?:png|jpeg|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(value);
      if (inlineImage || allowedAttributes.has(name) || /^(?:aria|data)-/.test(name)) continue;
      node.removeAttribute(name);
    }
    if (node.localName === 'style') node.textContent = node.textContent.replaceAll('<', '\\3C ');
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="${policy}"></head><body>${template.innerHTML}</body></html>`;
}
