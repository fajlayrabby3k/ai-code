import './style.css';
import {imageSearchQuery} from '../lib/image-query.js';
import {requestsOnlineResearch} from '../lib/online-research.js';
import {collectProjectFiles, projectArchive} from '../lib/project-files.js';
import {directFileName, fetchSourceFile, saveDownload, searchReport} from './source-download.js';
import {quickStart} from './quick-start.js';
import {canPreview, makePreview} from './preview.js';

const root = document.querySelector('#app');
const themeKey = 'kodoghor-theme';
const themeColors = {light: '#f5f6f3', dark: '#141a16'};
let theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
try {
  const saved = localStorage.getItem(themeKey);
  if (saved === 'light' || saved === 'dark') theme = saved;
} catch {}

function applyTheme() {
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]').content = themeColors[theme];
}
applyTheme();

function themeControl() {
  return el('select', {
    class: 'theme-select', 'aria-label': 'Color theme',
    onchange: event => {
      theme = event.currentTarget.value;
      applyTheme();
      try { localStorage.setItem(themeKey, theme); } catch {}
    }
  }, el('option', {value: 'light', selected: theme === 'light'}, 'Light'),
  el('option', {value: 'dark', selected: theme === 'dark'}, 'Dark'));
}
const state = {user: null, projects: [], project: null, file: null, proposals: [], busy: false, page: 'studio'};
const storage = new TextEncoder();
const initialInvite = new URLSearchParams(location.hash.slice(1)).get('invite');
if (initialInvite && /^[a-f0-9]{64}$/.test(initialInvite)) {
  state.mode = 'register';
  state.enrollment = initialInvite;
  history.replaceState(null, '', location.pathname + location.search);
}

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'sandbox') node.setAttribute(key, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children.flat(Infinity).filter(value => value !== null && value !== undefined && value !== false));
  return node;
}
const button = (label, action, kind = '', disabled = false) => el('button', {
  type: 'button', class: kind, disabled, onclick: () => perform(action)
}, label);
const form = (action, ...children) => el('form', {
  onsubmit: event => {
    event.preventDefault();
    if (event.currentTarget.dataset.pending) return;
    const target = event.currentTarget;
    target.dataset.pending = '1';
    const submit = target.querySelector('button[type="submit"]');
    if (submit) submit.disabled = true;
    perform(() => action(new FormData(target), target)).finally(() => {
      delete target.dataset.pending;
      if (submit) submit.disabled = false;
    });
  }
}, children);
const submit = (label, disabled = false) => el('button', {class: 'primary', type: 'submit', disabled}, label);
const field = (label, name, props = {}) => el('label', {}, label, el('input', {name, ...props}));
const note = (message, kind = '') => el('p', {class: 'note ' + kind}, message);
function flash(message, error = false) {
  const target = document.querySelector('#notice');
  if (target) {
    target.textContent = message;
    target.className = error ? 'notice error' : 'notice';
  }
}
async function perform(action) {
  try { await action(); } catch (error) { flash(error.message, true); }
}
async function api(path, method = 'GET', data, signal) {
  const response = await fetch('/api/' + path, {
    method, signal, headers: data === undefined ? undefined : {'Content-Type': 'application/json'},
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'The request failed.');
  return value;
}
const projectPath = () => 'projects/' + state.project.id;
const filePath = path => projectPath() + '/files?path=' + encodeURIComponent(path);
const download = (path, label = 'Download') => el('a', {class: 'button', href: '/api/' + path + '&download=1'}, label);
function brand() {
  return el('div', {class: 'brand'}, el('span', {class: 'mark', 'aria-hidden': 'true'}, '⌘'),
    el('div', {}, el('strong', {}, 'Kodoghor'), el('small', {}, 'AI Coding Studio')));
}
async function signedIn(user) {
  state.user = user;
  state.projects = await api('projects');
  state.page = 'studio';
  if (state.projects.length) await openProject(state.projects[0].id);
  else render();
}
function auth() {
  const modes = {login: 'Log in', register: 'Register'};
  const mode = state.mode || 'login';
  return el('main', {class: 'auth'},
    el('section', {class: 'auth-intro'}, el('div', {class: 'illustration', 'aria-hidden': 'true'}, '{ }'),
      el('h1', {}, 'Your own', el('br'), 'coding workspace.'),
      note('Write prompts in Bengali or English. Review code before saving it.')),
    el('section', {class: 'auth-card'}, el('h2', {}, modes[mode]),
      form(async data => {
        const payload = Object.fromEntries(data);
        if (mode === 'register' && state.enrollment) payload.token = state.enrollment;
        const user = await api('auth/' + mode, 'POST', payload);
        state.enrollment = null;
        await signedIn(user);
      },
        field('Email', 'email', {type: 'email', required: true, autocomplete: 'username'}),
        field('Password', 'password', {type: 'password', required: true, minLength: mode === 'login' ? 1 : 12,
          autocomplete: mode === 'login' ? 'current-password' : 'new-password'}),
        mode === 'register' && !state.enrollment && field('Invitation code', 'token', {required: true, type: 'password'}),
        submit(modes[mode])),
      el('div', {class: 'auth-switch'}, Object.entries(modes).filter(([key]) => key !== mode)
        .map(([key,label]) => button(label, () => { state.mode = key; render(); }, 'plain')))));
}
async function openProject(id) {
  const project = await api('projects/' + id);
  state.project = project;
  state.file = null;
  state.proposals = [];
  state.manual = false;
  state.draft = '';
  render();
}
function sidebar() {
  return el('aside', {class: 'sidebar'},
    el('div', {class: 'side-title'}, el('h2', {}, 'Projects')),
    form(async data => {
      const project = await api('projects', 'POST', {name: data.get('name')});
      state.projects.unshift(project);
      state.page = 'studio';
      await openProject(project.id);
    }, el('div', {class: 'inline'}, el('input', {name: 'name', placeholder: 'New project…', required: true,
      maxLength: 50, disabled: state.busy, 'aria-label': 'New project name'}),
    el('button', {type: 'submit', title: 'Create project', 'aria-label': 'Create project', disabled: state.busy}, '+'))),
    el('nav', {'aria-label': 'Projects'}, state.projects.map(project => {
      const active = project.id === state.project?.id && state.page === 'studio';
      const item = button(project.name, async () => {
        state.page = 'studio';
        await openProject(project.id);
      }, active ? 'nav project-link active' : 'nav project-link', state.busy);
      if (active) item.setAttribute('aria-current', 'true');
      return item;
    })),
    state.project && state.page === 'studio' && el('div', {class: 'files'},
      el('div', {class: 'side-title'}, el('h2', {}, 'Files')),
      state.project.files.length === 0 && note('Saved files will appear here.'),
      el('nav', {'aria-label': 'Files'}, state.project.files.map(file => {
        const active = state.file?.path === file.path;
        const item = button(file.path, async () => {
          state.file = await api(filePath(file.path));
          render();
          if (matchMedia('(max-width: 740px)').matches) {
            document.querySelector('.inspector')?.scrollIntoView({block: 'start'});
          }
        }, active ? 'nav file active' : 'nav file', state.busy);
        if (active) item.setAttribute('aria-current', 'true');
        return item;
      }))));
}
function modelStatus() {
  return el('div', {class: 'model-status'}, el('span', {class: 'dot'}), el('div', {role: 'status'},
    el('strong', {}, 'Cloud model'), el('span', {id: 'model-label'}, state.cloudStatus || 'Ready')),
    state.interrupt && button('Stop waiting', state.interrupt, '', state.stopping));
}
async function runPrompt(prompt, mode) {
  const researchOnly = mode === 'search' || Boolean(imageSearchQuery(prompt));
  const webSearch = researchOnly || mode === 'code-web' || requestsOnlineResearch(prompt);
  if (state.busy) return;
  prompt = prompt.trim();
  if (!prompt || prompt.length > 1100) throw new Error('Enter a prompt between 1 and 1,100 characters.');
  state.draft = prompt;
  state.busy = true;
  render();
  try {
    const project = state.project;
    const selectedFile = state.file;
    const paths = project.files.map(file => file.path);
    let result = webSearch ? null : quickStart(prompt, paths, selectedFile);
    if (!result) {
      const controller = new AbortController();
      state.cloudStatus = webSearch ? 'Searching the web…' : 'Generating code…';
      state.interrupt = () => {
        state.stopping = true;
        controller.abort();
      };
      render();
      result = await api(projectPath() + '/generate', 'POST', {
        prompt, selectedPath: researchOnly ? null : selectedFile?.path ?? null, webSearch, researchOnly
      },
        controller.signal);
      state.interrupt = null;
    }
    const proposals = (researchOnly ? [] : result.files).map(file => {
      const existing = project.files.find(item => item.path === file.path);
      if (existing && (selectedFile?.path !== file.path || result.selectedVersion !== selectedFile.version)) return null;
      return {...file, baseVersion: existing ? selectedFile.version : null, before: existing ? selectedFile.content : null};
    }).filter(Boolean);
    const skipped = !researchOnly && proposals.length < result.files.length
      ? '\n\nSome existing files were skipped. Open the file before requesting an edit. For large files, edit the code directly.' : '';
    const noFiles = proposals.length || webSearch ? '' : '\n\nNo files were proposed for review.';
    const answer = (result.answer || (proposals.length ? 'Review the proposed files.' : '')) + skipped + noFiles;
    const sources = result.sources ?? [];
    await api(projectPath() + '/turns', 'POST', {prompt, answer, sources});
    project.messages.push({role: 'user', body: prompt}, {role: 'assistant', body: answer, sources});
    state.draft = '';
    if (!researchOnly) state.proposals = proposals;
  } catch (error) {
    state.draft = prompt;
    if (error.name !== 'AbortError') throw error;
  } finally {
    state.busy = false;
    state.stopping = false;
    state.interrupt = null;
    state.cloudStatus = null;
    render();
  }
}
function snippet(content) {
  return el('pre', {}, el('code', {}, content));
}
function fileViews(file, code, proposed = false) {
  if (!canPreview(file.path)) {
    return el('div', {class: 'file-view'}, code, note('Preview is available for HTML files.'));
  }
  const projectId = state.project.id;
  const savedPaths = new Set(state.project.files.map(item => item.path));
  const draftStyles = new Map(proposed ? state.proposals.map(item => [item.path, item.content]) : []);
  const codePanel = el('div', {class: 'code-panel'}, code);
  const previewPanel = el('div', {class: 'preview-panel', hidden: true});
  const group = el('div', {class: 'file-tabs', role: 'group', 'aria-label': file.path + ' views'});
  let requested = false;
  const codeButton = button('Code', () => select(false));
  const previewButton = button('Preview', () => select(true));
  group.append(codeButton, previewButton);
  function select(showPreview) {
    codeButton.setAttribute('aria-pressed', String(!showPreview));
    previewButton.setAttribute('aria-pressed', String(showPreview));
    codePanel.hidden = showPreview;
    previewPanel.hidden = !showPreview;
    if (showPreview && !requested) void loadPreview();
  }
  async function loadPreview() {
    requested = true;
    const status = note('Preparing preview…');
    status.setAttribute('role', 'status');
    previewPanel.replaceChildren(status);
    try {
      const source = await makePreview(file, async path => {
        if (draftStyles.has(path)) return draftStyles.get(path);
        if (!savedPaths.has(path)) return null;
        const css = await api('projects/' + projectId + '/files?path=' + encodeURIComponent(path));
        return css.content;
      });
      previewPanel.replaceChildren(el('iframe', {
        class: 'preview-frame', title: file.path + ' preview', referrerPolicy: 'no-referrer',
        srcdoc: source, sandbox: ''
      }), note('HTML and CSS preview. JavaScript and external resources are disabled.'));
    } catch {
      requested = false;
      status.textContent = 'Could not open the preview. Select Preview to retry.';
    }
  }
  select(false);
  return el('div', {class: 'file-view'}, group, codePanel, previewPanel);
}
async function saveProposal(proposal) {
  const project = state.project;
  const result = await api(projectPath() + '/files', 'PUT', {
    path: proposal.path, content: proposal.content, baseVersion: proposal.baseVersion
  });
  if (project !== state.project || !state.user) return;
  project.files = [...project.files.filter(file => file.path !== proposal.path), result]
    .sort((a,b) => a.path.localeCompare(b.path));
  state.file = {...result, content: proposal.content};
  state.proposals = state.proposals.filter(file => file !== proposal);
  render();
  flash('File saved.');
}
function projectTools() {
  const project = state.project;
  const files = collectProjectFiles(project.files, state.proposals);
  if (!files.size) return null;
  const html = [...files.keys()].filter(canPreview).sort((a, b) =>
    Number(b.toLowerCase() === 'index.html') - Number(a.toLowerCase() === 'index.html') || a.localeCompare(b));
  async function readFile(path) {
    const file = files.get(path);
    if (!file) return null;
    if (typeof file.content === 'string') return file.content;
    return (await api('projects/' + project.id + '/files?path=' + encodeURIComponent(path))).content;
  }
  const view = el('div', {class: 'project-preview', hidden: true});
  let renderId = 0;
  async function showPreview(path) {
    const id = ++renderId;
    view.replaceChildren(note('Preparing project preview…'));
    try {
      const content = await readFile(path);
      const source = await makePreview({path, content}, readFile);
      if (id !== renderId) return;
      view.replaceChildren(el('iframe', {class: 'preview-frame', title: 'Project preview: ' + path,
        referrerPolicy: 'no-referrer', sandbox: '', srcdoc: source}));
    } catch {
      if (id === renderId) view.replaceChildren(note('Could not open the project preview.'));
    }
  }
  const page = el('select', {class: 'preview-entry', 'aria-label': 'Preview page', hidden: true,
    onchange: event => showPreview(event.currentTarget.value)}, html.map(path => el('option', {value: path}, path)));
  const previewButton = html.length ? button('Project Preview', () => {
    view.hidden = !view.hidden;
    page.hidden = view.hidden || html.length < 2;
    previewButton.setAttribute('aria-expanded', String(!view.hidden));
    if (!view.hidden) return showPreview(page.value);
  }) : null;
  previewButton?.setAttribute('aria-expanded', 'false');
  let downloading = false;
  const zip = button('Download ZIP', async () => {
    if (downloading) return;
    downloading = true;
    zip.disabled = true;
    try {
      const archive = await projectArchive(files, readFile);
      const name = project.name.replace(/[^\p{L}\p{N}_.-]+/gu, '-').replace(/^[-.]+|[-.]+$/g, '');
      saveDownload(new Blob([archive], {type: 'application/zip'}), (name || 'kodoghor-project') + '.zip');
    } finally {
      downloading = false;
      zip.disabled = false;
    }
  });
  return el('section', {class: 'project-tools', 'aria-label': 'Project files'},
    el('div', {class: 'actions'}, previewButton, zip), page,
    state.proposals.length > 0 && note('Preview and ZIP include pending changes.'),
    view);
}

function inspector() {
  return el('aside', {class: 'inspector'}, el('div', {class: 'section-title'}, el('h2', {}, 'File Review'),
      button(state.manual ? 'Close' : 'Add Code', () => { state.manual = !state.manual; render(); }, '', state.busy)),
    projectTools(),
    state.manual && el('div', {class: 'file-card'}, form(data => {
      const path = data.get('path');
      const content = data.get('content');
      if (!path.split('/').every(part => /^[a-zA-Z0-9_. -]+$/.test(part) &&
          part.trim() === part && !['.','..'].includes(part)) || storage.encode(content).length > 96 * 1024) {
        throw new Error('Enter a relative ASCII file path and up to 96 KiB of code.');
      }
      const existing = state.project.files.find(file => file.path === path);
      if (existing && state.file?.path !== path) throw new Error('Open the existing file first.');
      const proposal = {path, content, baseVersion: existing ? state.file.version : null,
        before: existing ? state.file.content : null};
      state.proposals = [...state.proposals.filter(file => file.path !== path), proposal];
      state.manual = false;
      render();
    }, field('File path', 'path', {required: true, maxLength: 240, value: state.file?.path ?? '', placeholder: 'src/main.py'}),
    el('label', {}, 'Code', el('textarea', {name: 'content', rows: 6, value: state.file?.content ?? ''})),
    submit('Review Code', state.busy))),
    !state.manual && !state.proposals.length && !state.file && el('div', {class: 'empty-file'},
      el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '⌑'),
      el('h3', {}, 'Select a file'), note('Open a saved file or review a proposed change here.')),
    state.proposals.map(proposal => el('article', {class: 'file-card'},
      el('div', {class: 'file-heading'}, el('strong', {}, proposal.path),
        el('span', {}, proposal.before === null ? 'New file' : 'Proposed changes')),
      fileViews(proposal, [
        proposal.before !== null && el('details', {}, el('summary', {}, 'Current code'), snippet(proposal.before)),
        snippet(proposal.content)
      ], true),
      el('div', {class: 'actions'},
        button('Approve and Save', eventlessSave(proposal), 'primary', state.busy),
        button('Download', () => saveDownload(new Blob([proposal.content], {type: 'text/plain;charset=utf-8'}),
          proposal.path.split('/').at(-1))),
        button('Discard', () => { state.proposals = state.proposals.filter(file => file !== proposal); render(); }, '', state.busy)))),
    state.file && el('article', {class: 'file-card'}, el('div', {class: 'file-heading'},
      el('strong', {}, state.file.path), el('span', {}, 'Saved file')),
    fileViews(state.file, snippet(state.file.content)), el('div', {class: 'actions'},
      button('Copy', async () => { await navigator.clipboard.writeText(state.file.content); flash('Code copied.'); }),
      download(filePath(state.file.path)))));
}
function eventlessSave(proposal) {
  return async () => {
    if (proposal.saving) return;
    proposal.saving = true;
    try { await saveProposal(proposal); } finally { proposal.saving = false; }
  };
}
function messageSources(message) {
  return el('div', {class: 'message-sources'},
    el('div', {class: 'source-heading'}, el('h3', {}, 'Sources'),
      button('Download results', () => {
        const report = searchReport(message.body, message.sources);
        saveDownload(new Blob([report], {type: 'text/plain;charset=utf-8'}), 'kodoghor-search.txt');
      })),
    el('ol', {}, message.sources.map(source => {
      const fileUrl = source.downloadUrl || source.url;
      const fileName = directFileName(fileUrl);
      return el('li', {},
        el('a', {href: source.url, target: '_blank', rel: 'noopener noreferrer'}, source.title),
        source.thumbnail && el('a', {class: 'source-image', href: source.url, target: '_blank', rel: 'noopener noreferrer'},
          el('img', {src: source.thumbnail, alt: source.title, loading: 'lazy', referrerPolicy: 'no-referrer'})),
        source.snippet && el('span', {}, source.snippet),
        source.downloadUrl && el('a', {class: 'original-image', href: source.downloadUrl, target: '_blank', rel: 'noopener noreferrer'}, 'Open original'),
        fileName && button('Download file', async () => {
          saveDownload(await fetchSourceFile(fileUrl), fileName);
        }, 'plain'));
    })));
}

function studio() {
  if (!state.project) return el('section', {class: 'welcome no-project'},
    el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '⌘'), el('h1', {}, 'Create your first project'),
    note('Enter a project name in the sidebar.'));
  const examples = ['Create a simple HTML landing page', 'Create a sales page for a demo product', 'Write a Python function that counts words'];
  return el('div', {class: 'studio'}, el('main', {class: 'chat'},
    el('div', {class: 'section-title'}, el('h2', {}, state.project.name)),
    el('div', {class: 'conversation', role: 'log', 'aria-label': 'Project conversation'}, el('div', {class: 'thread'},
      state.project.messages.length === 0 && el('div', {class: 'welcome'},
        el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '✦'),
        el('h1', {}, 'What are you building?'),
        note('Write code, edit a saved file, or review your own code for security issues.'),
        el('div', {class: 'suggestions'}, examples.map(example => button(example + ' ↗', () => {
          const input = document.querySelector('#prompt');
          input.value = example;
          input.focus();
        }, '', state.busy)))),
      state.project.messages.map(message => el('article', {class: 'message ' + message.role},
        el('strong', {}, message.role === 'user' ? 'You' : 'Kodoghor'), el('p', {}, message.body),
        Boolean(message.sources?.length) && messageSources(message))))),
    el('footer', {class: 'chat-footer'}, form(async data => runPrompt(data.get('prompt'), data.get('mode')),
      el('div', {class: 'composer'},
        state.file && el('div', {class: 'actions'}, el('span', {class: 'chip'}, state.file.path),
          button('Remove from context', () => { state.draft = document.querySelector('#prompt').value; state.file = null; render(); }, 'plain', state.busy)),
        el('textarea', {id: 'prompt', name: 'prompt', value: state.draft ?? '', rows: 3, maxLength: 1100,
          required: true, disabled: state.busy, placeholder: 'Write a prompt in Bengali or English…', 'aria-label': 'Prompt'}),
        el('div', {class: 'compose-bottom'},
          el('select', {class: 'request-mode', name: 'mode', 'aria-label': 'Request mode', disabled: state.busy,
            title: 'Web searches send only your prompt to the search provider.',
            onchange: event => { state.requestMode = event.currentTarget.value; }},
          [['code', 'Code'], ['search', 'Web search'], ['code-web', 'Code + web']].map(([value, label]) =>
            el('option', {value, selected: (state.requestMode ?? 'code') === value}, label))),
          submit(state.busy ? 'Working…' : 'Send ↑', state.busy)))),
    modelStatus())), inspector());
}
async function openAdmin() {
  state.guidance = await api('admin/guidance');
  state.page = 'admin';
  state.edit = null;
  state.invite = '';
  render();
}
function admin() {
  const current = state.edit;
  const kinds = {rule: 'Rule', example: 'Question and answer example', reference: 'Code reference'};
  return el('main', {class: 'admin'},
    el('h1', {}, 'Teach AI'),
    note('Add rules, examples, and references to guide responses.'),
    el('section', {class: 'admin-card'}, el('h2', {}, 'Invitations'),
      button('Create a single-use invitation', async () => {
        state.invite = (await api('admin/invites', 'POST', {})).code;
        render();
      }),
      state.invite && el('p', {class: 'invite'}, el('code', {}, state.invite),
        button('Copy invitation link', async () => {
          await navigator.clipboard.writeText(location.origin + '/#invite=' + state.invite);
          flash('Invitation link copied.');
        }))),
    el('section', {class: 'admin-card'}, el('h2', {}, current ? 'Edit guidance' : 'Add guidance'),
      form(async data => {
        const upload = data.get('upload');
        const payload = {kind: data.get('kind'), title: data.get('title'), body: data.get('body'), shared: data.has('shared')};
        if (upload?.name) {
          if (upload.size > 96 * 1024) throw new Error('Reference files must be 96 KiB or smaller.');
          payload.upload = await upload.text();
          if (storage.encode(payload.upload).length > 96 * 1024) throw new Error('Text exceeds 96 KiB.');
        }
        await api('admin/guidance' + (current ? '/' + current.id : ''), current ? 'PUT' : 'POST', payload);
        await openAdmin();
        flash('Guidance saved.');
      }, el('label', {}, 'Type', el('select', {name: 'kind', onchange: event => {
        document.querySelector('#ref-upload').hidden = event.target.value !== 'reference';
      }}, Object.entries(kinds).map(([value,label]) => el('option', {value, selected: current?.kind === value}, label)))),
      field('Title', 'title', {required: true, value: current?.title ?? ''}),
      el('label', {}, 'Rule, question and answer, or reference description',
        el('textarea', {name: 'body', value: current?.body ?? '', rows: 5})),
      el('div', {id: 'ref-upload', hidden: current?.kind !== 'reference'}, field('UTF-8 code file (optional)', 'upload', {type: 'file'})),
      el('label', {class: 'check'}, el('input', {type: 'checkbox', name: 'shared', checked: Boolean(current?.shared)}),
        'Share with users\' browsers'),
      el('div', {class: 'actions'}, submit('Save'), current && button('Cancel', () => { state.edit = null; render(); })))),
    el('section', {class: 'admin-card'}, el('h2', {}, 'Saved guidance'),
      state.guidance.length === 0 && note('No guidance added yet.'),
      state.guidance.map(item => el('article', {class: 'guidance-row'},
        el('div', {}, el('strong', {}, item.title), note(kinds[item.kind] + ' · ' + (item.shared ? 'Shared' : 'Private'))),
        el('div', {class: 'actions'}, item.uploaded && download('admin/guidance/' + item.id + '?file=1', 'Reference'),
          button('Edit', () => { state.edit = item; render(); }),
          button('Delete', async () => {
            if (!confirm('Delete this guidance?')) return;
            await api('admin/guidance/' + item.id, 'DELETE');
            await openAdmin();
          }))))));
}
function render() {
  root.replaceChildren(
    el('header', {class: 'topbar'}, brand(),
      el('div', {class: 'top-actions'},
        themeControl(),
        state.user?.role === 'admin' && button(state.page === 'admin' ? 'Studio' : 'Teach AI', async () => {
          if (state.page === 'admin') { state.page = 'studio'; render(); }
          else await openAdmin();
        }, '', state.busy),
        state.user && el('span', {class: 'email'}, state.user.email),
        state.user && button('Log out', async () => {
          await api('auth/logout', 'POST', {});
          Object.assign(state, {user: null, projects: [], project: null, file: null, proposals: [],
            guidance: [], draft: '', invite: '', edit: null, manual: false, mode: 'login'});
          render();
        }, '', state.busy))),
    el('div', {id: 'notice', class: 'notice', role: 'status'}),
    state.user ? el('div', {class: state.page === 'studio' && state.project ? 'workspace studio-workspace' : 'workspace'}, sidebar(), state.page === 'admin' ? admin() : studio()) : auth());
  const conversation = document.querySelector('.conversation');
  if (conversation) conversation.scrollTop = conversation.scrollHeight;
}
render();
fetch('/api/auth/me').then(async response => {
  if (response.ok) await signedIn(await response.json());
  else if (response.status !== 401) flash('Could not verify your session.', true);
}).catch(error => flash(error.message, true));
