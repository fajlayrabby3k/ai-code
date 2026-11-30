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

export function projectPreviewEntries(paths) {
  const pages = paths.filter(canPreview).sort((a, b) =>
    Number(b.toLowerCase() === 'index.html') - Number(a.toLowerCase() === 'index.html') || a.localeCompare(b));
  const styles = paths.filter(path => /\.css$/i.test(path));
  return {pages, styles};
}

export const styleSample = `<!doctype html>
<main>
  <h1>Style preview</h1>
  <p>Add an HTML file to see these styles applied to your own page.</p>
  <section class="card">
    <h2>Example card</h2>
    <p>Sample text, form controls, and a button.</p>
    <label>Example input <input placeholder="Example"></label>
    <button type="button" class="button">Example button</button>
  </section>
</main>`;

function localStylesheet(page, href) {
  if (!href || /^(?:\w+:|\/\/)|[\\]/.test(href)) return null;
  const origin = 'https://preview.invalid';
  try {
    const url = new URL(href, origin + '/' + page.split('/').map(encodeURIComponent).join('/'));
    const path = decodeURIComponent(url.pathname.slice(1));
    return url.origin === origin && /\.css$/i.test(path) ? path : null;
  } catch {
    return null;
  }
}

export async function resolveStylesheet(path, readStylesheet, ancestors = [], budget = {remaining: 48}) {
  if (ancestors.length >= 5 || ancestors.includes(path) || budget.remaining <= 0) return '';
  budget.remaining--;
  const content = await readStylesheet(path);
  if (typeof content !== 'string') return null;
  const imports = [...content.matchAll(/^([ \t]*)@import\s+(?:url\(\s*)?(['"])([^'"]+)\2\s*\)?(?:[ \t]+([^;]+))?;/gmi)].slice(0, 12);
  const expanded = await Promise.all(imports.map(async ([, , , href, media]) => {
    const imported = localStylesheet(path, href);
    if (!imported) return '';
    const css = await resolveStylesheet(imported, readStylesheet, [...ancestors, path], budget);
    if (!css || !media) return css || '';
    return `@media ${media} {\n${css}\n}`;
  }));
  let result = '', cursor = 0;
  imports.forEach((rule, index) => {
    result += content.slice(cursor, rule.index) + expanded[index];
    cursor = rule.index + rule[0].length;
  });
  return result + content.slice(cursor);
}

export async function makePreview(page, readStylesheet, fallbackStyles = []) {
  const template = document.createElement('template');
  template.innerHTML = page.content;
  template.content.querySelectorAll(blockedElements).forEach(node => node.remove());
  const links = [...template.content.querySelectorAll('link')];
  const styles = new Map();
  const budget = {remaining: 48};
  const readLocal = path => {
    if (!styles.has(path) && styles.size < 24) styles.set(path, readStylesheet(path));
    return styles.get(path);
  };
  let linkedStyles = 0;
  await Promise.all(links.map(async link => {
    const path = link.relList.contains('stylesheet') && localStylesheet(page.path, link.getAttribute('href'));
    if (!path) return;
    const css = await resolveStylesheet(path, readLocal, [], budget);
    if (typeof css !== 'string') return;
    const style = document.createElement('style');
    style.textContent = css;
    if (link.media) style.media = link.media;
    linkedStyles++;
    link.replaceWith(style);
  }));
  links.forEach(link => link.remove());
  if (!linkedStyles) {
    const contents = await Promise.all(fallbackStyles.slice(0, 12).map(path => resolveStylesheet(path, readLocal, [], budget)));
    const style = document.createElement('style');
    style.textContent = contents.filter(content => typeof content === 'string').join('\n');
    if (style.textContent) template.content.prepend(style);
  }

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
