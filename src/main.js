import './style.css';
import {quickStart} from './quick-start.js';
import {canPreview, makePreview} from './preview.js';

const root = document.querySelector('#app');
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
async function api(path, method = 'GET', data) {
  const response = await fetch('/api/' + path, {
    method, headers: data === undefined ? undefined : {'Content-Type': 'application/json'},
    body: data === undefined ? undefined : JSON.stringify(data)
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || 'অনুরোধ ব্যর্থ হয়েছে।');
  return value;
}
const projectPath = () => 'projects/' + state.project.id;
const filePath = path => projectPath() + '/files?path=' + encodeURIComponent(path);
const download = (path, label = 'ডাউনলোড') => el('a', {class: 'button', href: '/api/' + path + '&download=1'}, label);
function brand() {
  return el('div', {class: 'brand'}, el('span', {class: 'mark', 'aria-hidden': 'true'}, '⌘'),
    el('div', {}, el('strong', {}, 'কোডঘর'), el('small', {}, 'AI কোড স্টুডিও')));
}
async function signedIn(user) {
  state.user = user;
  state.projects = await api('projects');
  state.page = 'studio';
  if (state.projects.length) await openProject(state.projects[0].id);
  else render();
}
function auth() {
  const modes = {login: 'লগইন', register: 'রেজিস্ট্রেশন'};
  const mode = state.mode || 'login';
  return el('main', {class: 'auth'},
    el('section', {class: 'auth-intro'}, el('div', {class: 'illustration', 'aria-hidden': 'true'}, '{ }'),
      el('h1', {}, 'আপনার কোডের', el('br'), 'নিজস্ব কর্মক্ষেত্র।'),
      note('বাংলা কিংবা ইংরেজিতে নির্দেশ দিন। কোড দেখুন, যাচাই করুন, তারপর সেভ করুন।')),
    el('section', {class: 'auth-card'}, el('h2', {}, modes[mode]),
      form(async data => {
        const payload = Object.fromEntries(data);
        if (mode === 'register' && state.enrollment) payload.token = state.enrollment;
        const user = await api('auth/' + mode, 'POST', payload);
        state.enrollment = null;
        await signedIn(user);
      },
        field('ইমেইল', 'email', {type: 'email', required: true, autocomplete: 'username'}),
        field('পাসওয়ার্ড', 'password', {type: 'password', required: true, minLength: mode === 'login' ? 1 : 12,
          autocomplete: mode === 'login' ? 'current-password' : 'new-password'}),
        mode === 'register' && !state.enrollment && field('আমন্ত্রণ কোড', 'token', {required: true, type: 'password'}),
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
    el('div', {class: 'side-title'}, el('h2', {}, 'প্রজেক্ট'), el('span', {}, state.projects.length)),
    form(async data => {
      const project = await api('projects', 'POST', {name: data.get('name')});
      state.projects.unshift(project);
      state.page = 'studio';
      await openProject(project.id);
    }, el('div', {class: 'inline'}, el('input', {name: 'name', placeholder: 'নতুন প্রজেক্টের নাম', required: true,
      maxLength: 50, disabled: state.busy, 'aria-label': 'নতুন প্রজেক্টের নাম'}),
    el('button', {type: 'submit', title: 'প্রজেক্ট তৈরি করুন', 'aria-label': 'প্রজেক্ট তৈরি করুন', disabled: state.busy}, '+'))),
    el('nav', {'aria-label': 'প্রজেক্ট'}, state.projects.map(project => button('▱  ' + project.name, async () => {
      state.page = 'studio';
      await openProject(project.id);
    }, project.id === state.project?.id ? 'nav active' : 'nav', state.busy))),
    state.project && state.page === 'studio' && el('div', {class: 'files'},
      el('div', {class: 'side-title'}, el('h2', {}, 'ফাইল'), el('span', {}, state.project.files.length)),
      state.project.files.length === 0 && note('সেভ করা ফাইল এখানে দেখা যাবে।'),
      state.project.files.map(file => button('◇  ' + file.path, async () => {
        state.file = await api(filePath(file.path));
        render();
      }, state.file?.path === file.path ? 'nav file active' : 'nav file', state.busy))));
}
function modelStatus() {
  const progress = el('progress', {max: 1, value: state.progress?.progress ?? 0});
  const label = el('span', {id: 'model-label'}, state.progress?.text ||
    (navigator.gpu ? 'চালুর জন্য প্রস্তুত' : 'এই ব্রাউজারে WebGPU নেই'));
  return el('div', {class: 'model-status'}, el('span', {class: 'dot'}), el('div', {},
    el('strong', {}, 'ব্রাউজার মডেল'), label,
    el('div', {id: 'model-progress', hidden: !state.busy || state.progress?.progress == null}, progress)),
    state.interrupt && button('থামান', state.interrupt, '', state.stopping));
}
async function runPrompt(prompt) {
  if (state.busy) return;
  prompt = prompt.trim();
  if (!prompt || prompt.length > 1100) throw new Error('১ থেকে ১১০০ অক্ষরের নির্দেশ দিন।');
  state.draft = prompt;
  state.busy = true;
  render();
  try {
    const project = state.project;
    const history = [...project.messages];
    const selectedFile = state.file;
    const paths = project.files.map(file => file.path);
    const starter = quickStart(prompt, paths, selectedFile);
    if (!starter) {
      state.progress = {text: 'মডেল প্রস্তুত হচ্ছে…'};
      render();
    }
    await api(projectPath() + '/messages', 'POST', {role: 'user', body: prompt});
    project.messages.push({role: 'user', body: prompt});
    state.draft = '';
    render();
    let result = starter;
    if (!result) {
      const {loadModel, generate} = await import('./model.js');
      const [modelResult, guidanceResult] = await Promise.allSettled([
        loadModel(report => {
          const percent = Math.round(report.progress * 100);
          state.progress = {progress: report.progress, text: percent < 100
            ? 'মডেল লোড হচ্ছে · ' + percent + '%'
            : 'মডেল চালু হচ্ছে…'};
          const meter = document.querySelector('#model-progress');
          meter.hidden = percent >= 100;
          meter.firstChild.value = report.progress;
          document.querySelector('#model-label').textContent = state.progress.text;
        }),
        api('context', 'POST', {prompt})
      ]);
      if (modelResult.status === 'rejected') throw modelResult.reason;
      if (guidanceResult.status === 'rejected') throw guidanceResult.reason;
      const engine = modelResult.value;
      const guidance = guidanceResult.value;
      state.progress = {text: 'কোড তৈরি হচ্ছে…'};
      state.interrupt = () => {
        state.stopping = true;
        engine.interruptGenerate();
        render();
      };
      render();
      let lastUpdate = 0;
      const started = Date.now();
      result = await generate(engine, {prompt, guidance, history, paths, file: selectedFile}, length => {
        const time = Date.now();
        if (time - lastUpdate < 500 || state.stopping) return;
        lastUpdate = time;
        state.progress = {text: `কোড তৈরি হচ্ছে · ${Math.round((time - started) / 1000)} সেকেন্ড · ${length} অক্ষর`};
        document.querySelector('#model-label').textContent = state.progress.text;
      });
      state.progress = {text: 'চালু আছে'};
      if (state.stopping || !result) {
        state.draft = prompt;
        return;
      }
    }
    const proposals = result.files.map(file => {
      const existing = project.files.find(item => item.path === file.path);
      if (existing && (selectedFile?.path !== file.path || selectedFile.content.length > 2100)) return null;
      return {...file, baseVersion: existing ? selectedFile.version : null, before: existing ? selectedFile.content : null};
    }).filter(Boolean);
    const skipped = proposals.length < result.files.length
      ? '\n\nকিছু বিদ্যমান ফাইলের প্রস্তাব বাদ গেছে। সম্পাদনার আগে ফাইলটি খুলুন এবং বড় ফাইল হলে বর্তমান সংস্করণটি সরাসরি ব্যবহার করুন।' : '';
    const noFiles = proposals.length ? '' : '\n\nপর্যালোচনার জন্য কোনো ফাইল প্রস্তাব আসেনি।';
    const answer = (result.answer || (proposals.length ? 'ফাইলের প্রস্তাব দেখুন।' : '')) + skipped + noFiles;
    await api(projectPath() + '/messages', 'POST', {role: 'assistant', body: answer});
    project.messages.push({role: 'assistant', body: answer});
    state.proposals = proposals;
  } catch (error) {
    state.draft = prompt;
    if (state.progress?.text !== 'চালু আছে') state.progress = null;
    throw error;
  } finally {
    state.busy = false;
    state.stopping = false;
    state.interrupt = null;
    render();
  }
}
function snippet(content) {
  return el('pre', {}, el('code', {}, content));
}
function fileViews(file, code, proposed = false) {
  if (!canPreview(file.path)) {
    return el('div', {class: 'file-view'}, code, note('প্রিভিউ HTML ফাইলের জন্য উপলভ্য।'));
  }
  const projectId = state.project.id;
  const savedPaths = new Set(state.project.files.map(item => item.path));
  const draftStyles = new Map(proposed ? state.proposals.map(item => [item.path, item.content]) : []);
  const codePanel = el('div', {class: 'code-panel'}, code);
  const previewPanel = el('div', {class: 'preview-panel', hidden: true});
  const group = el('div', {class: 'file-tabs', role: 'group', 'aria-label': file.path + ' দেখুন'});
  let requested = false;
  const codeButton = button('কোড', () => select(false));
  const previewButton = button('প্রিভিউ', () => select(true));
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
    const status = note('প্রিভিউ তৈরি হচ্ছে…');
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
        class: 'preview-frame', title: file.path + ' প্রিভিউ', referrerPolicy: 'no-referrer',
        srcdoc: source, sandbox: ''
      }), note('HTML ও CSS প্রিভিউ। JavaScript ও বাইরের রিসোর্স বন্ধ।'));
    } catch {
      requested = false;
      status.textContent = 'প্রিভিউ খোলা যায়নি। আবার প্রিভিউ চাপুন।';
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
  flash('ফাইল সেভ হয়েছে।');
}
function inspector() {
  return el('aside', {class: 'inspector'}, el('div', {class: 'section-title'}, el('h2', {}, 'ফাইল পর্যালোচনা'),
      button(state.manual ? 'বন্ধ করুন' : 'নিজে কোড যোগ করুন', () => { state.manual = !state.manual; render(); }, '', state.busy)),
    state.manual && el('div', {class: 'file-card'}, form(data => {
      const path = data.get('path');
      const content = data.get('content');
      if (!path.split('/').every(part => /^[a-zA-Z0-9_. -]+$/.test(part) &&
          part.trim() === part && !['.','..'].includes(part)) || storage.encode(content).length > 96 * 1024) {
        throw new Error('আপেক্ষিক ASCII ফাইলপথ ও সর্বোচ্চ ৯৬ KiB কোড দিন।');
      }
      const existing = state.project.files.find(file => file.path === path);
      if (existing && state.file?.path !== path) throw new Error('বিদ্যমান ফাইলটি আগে খুলুন।');
      const proposal = {path, content, baseVersion: existing ? state.file.version : null,
        before: existing ? state.file.content : null};
      state.proposals = [...state.proposals.filter(file => file.path !== path), proposal];
      state.manual = false;
      render();
    }, field('ফাইলের পথ', 'path', {required: true, maxLength: 240, value: state.file?.path ?? '', placeholder: 'src/main.py'}),
    el('label', {}, 'কোড', el('textarea', {name: 'content', rows: 6, value: state.file?.content ?? ''})),
    submit('পর্যালোচনায় পাঠান', state.busy))),
    !state.manual && !state.proposals.length && !state.file && el('div', {class: 'empty-file'},
      el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '⌑'),
      el('h3', {}, 'ফাইল নির্বাচন করুন'), note('সেভ করা ফাইল অথবা মডেলের প্রস্তাব এখানে দেখতে পাবেন।')),
    state.proposals.map(proposal => el('article', {class: 'file-card'},
      el('div', {class: 'file-heading'}, el('strong', {}, proposal.path),
        el('span', {}, proposal.before === null ? 'নতুন ফাইল' : 'প্রস্তাবিত পরিবর্তন')),
      fileViews(proposal, [
        proposal.before !== null && el('details', {}, el('summary', {}, 'বর্তমান কোড'), snippet(proposal.before)),
        snippet(proposal.content)
      ], true),
      el('div', {class: 'actions'},
        button('অনুমোদন ও সেভ', eventlessSave(proposal), 'primary', state.busy),
        button('বাদ দিন', () => { state.proposals = state.proposals.filter(file => file !== proposal); render(); }, '', state.busy)))),
    state.file && el('article', {class: 'file-card'}, el('div', {class: 'file-heading'},
      el('strong', {}, state.file.path), el('span', {}, 'সেভ করা ফাইল')),
    fileViews(state.file, snippet(state.file.content)), el('div', {class: 'actions'},
      button('কপি', async () => { await navigator.clipboard.writeText(state.file.content); flash('কোড কপি হয়েছে।'); }),
      download(filePath(state.file.path)))));
}
function eventlessSave(proposal) {
  return async () => {
    if (proposal.saving) return;
    proposal.saving = true;
    try { await saveProposal(proposal); } finally { proposal.saving = false; }
  };
}
function studio() {
  if (!state.project) return el('section', {class: 'welcome no-project'},
    el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '⌘'), el('h1', {}, 'প্রথম প্রজেক্ট তৈরি করুন'),
    note('বাঁ পাশের ঘরে প্রজেক্টের নাম লিখে শুরু করুন।'));
  const examples = ['একটি সাধারণ HTML ল্যান্ডিং পেজ বানাও', 'Write a Python function that counts words', 'তিন ফাইলে একটি ক্যালকুলেটর তৈরি করো'];
  return el('div', {class: 'studio'}, el('main', {class: 'chat'},
    el('div', {class: 'section-title'}, el('h2', {}, state.project.name), el('span', {}, 'স্টুডিও')),
    el('div', {class: 'conversation', 'aria-live': 'polite'},
      state.project.messages.length === 0 && el('div', {class: 'welcome'},
        el('div', {class: 'icon-tile', 'aria-hidden': 'true'}, '✦'),
        el('h1', {}, 'আজ কী তৈরি করবেন?'),
        note('নতুন কোড লিখুন, সেভ করা ফাইল সংশোধন করুন, অথবা নিজের কোডের নিরাপত্তা খতিয়ে দেখুন।'),
        el('div', {class: 'suggestions'}, examples.map(example => button(example + ' ↗', () => {
          const input = document.querySelector('#prompt');
          input.value = example;
          input.focus();
        }, '', state.busy)))),
      state.project.messages.map(message => el('article', {class: 'message ' + message.role},
        el('strong', {}, message.role === 'user' ? 'আপনি' : 'কোডঘর'), el('p', {}, message.body)))),
    form(async data => runPrompt(data.get('prompt')),
      el('div', {class: 'composer'},
        state.file && el('div', {class: 'actions'}, el('span', {class: 'chip'}, state.file.path),
          button('প্রসঙ্গ থেকে সরান', () => { state.draft = document.querySelector('#prompt').value; state.file = null; render(); }, 'plain', state.busy)),
        el('textarea', {id: 'prompt', name: 'prompt', value: state.draft ?? '', rows: 3, maxLength: 1100,
          required: true, disabled: state.busy, placeholder: 'বাংলা বা ইংরেজিতে নির্দেশ লিখুন…', 'aria-label': 'নির্দেশ'}),
        el('div', {class: 'compose-bottom'},
          el('small', {}, 'কোড আপনার অনুমোদনের পরে সেভ হবে।'), submit(state.busy ? 'কাজ চলছে…' : 'পাঠান ↑', state.busy)))),
    modelStatus()), inspector());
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
  const kinds = {rule: 'নিয়ম', example: 'প্রশ্ন–উত্তরের উদাহরণ', reference: 'কোড রেফারেন্স'};
  return el('main', {class: 'admin'},
    el('h1', {}, 'AI শেখান'),
    note('নিয়ম, উদাহরণ ও রেফারেন্স পরের উত্তরের নির্দেশনা হিসেবে যোগ করুন। মডেলের ওজন বদলায় না।'),
    el('section', {class: 'admin-card'}, el('h2', {}, 'আমন্ত্রণ'),
      button('একবার ব্যবহারযোগ্য আমন্ত্রণ তৈরি করুন', async () => {
        state.invite = (await api('admin/invites', 'POST', {})).code;
        render();
      }),
      state.invite && el('p', {class: 'invite'}, el('code', {}, state.invite),
        button('আমন্ত্রণ লিংক কপি', async () => {
          await navigator.clipboard.writeText(location.origin + '/#invite=' + state.invite);
          flash('আমন্ত্রণ লিংক কপি হয়েছে।');
        }))),
    el('section', {class: 'admin-card'}, el('h2', {}, current ? 'নির্দেশনা সম্পাদনা' : 'নির্দেশনা যোগ করুন'),
      form(async data => {
        const upload = data.get('upload');
        const payload = {kind: data.get('kind'), title: data.get('title'), body: data.get('body'), shared: data.has('shared')};
        if (upload?.name) {
          if (upload.size > 96 * 1024) throw new Error('রেফারেন্সের সীমা ৯৬ KiB।');
          payload.upload = await upload.text();
          if (storage.encode(payload.upload).length > 96 * 1024) throw new Error('টেক্সটের আকার ৯৬ KiB ছাড়িয়েছে।');
        }
        await api('admin/guidance' + (current ? '/' + current.id : ''), current ? 'PUT' : 'POST', payload);
        await openAdmin();
        flash('নির্দেশনা সেভ হয়েছে।');
      }, el('label', {}, 'ধরন', el('select', {name: 'kind', onchange: event => {
        document.querySelector('#ref-upload').hidden = event.target.value !== 'reference';
      }}, Object.entries(kinds).map(([value,label]) => el('option', {value, selected: current?.kind === value}, label)))),
      field('শিরোনাম', 'title', {required: true, value: current?.title ?? ''}),
      el('label', {}, 'নিয়ম, প্রশ্ন–উত্তর অথবা রেফারেন্সের বিবরণ',
        el('textarea', {name: 'body', value: current?.body ?? '', rows: 5})),
      el('div', {id: 'ref-upload', hidden: current?.kind !== 'reference'}, field('UTF-8 কোড ফাইল (ঐচ্ছিক)', 'upload', {type: 'file'})),
      el('label', {class: 'check'}, el('input', {type: 'checkbox', name: 'shared', checked: Boolean(current?.shared)}),
        'ব্যবহারকারীর ব্রাউজারে পাঠানো যাবে'),
      el('div', {class: 'actions'}, submit('সেভ করুন'), current && button('বাতিল', () => { state.edit = null; render(); })))),
    el('section', {class: 'admin-card'}, el('h2', {}, 'সেভ করা নির্দেশনা'),
      state.guidance.length === 0 && note('এখনও কোনো নির্দেশনা যোগ করা হয়নি।'),
      state.guidance.map(item => el('article', {class: 'guidance-row'},
        el('div', {}, el('strong', {}, item.title), note(kinds[item.kind] + ' · ' + (item.shared ? 'শেয়ার করা' : 'ব্যক্তিগত'))),
        el('div', {class: 'actions'}, item.uploaded && download('admin/guidance/' + item.id + '?file=1', 'রেফারেন্স'),
          button('সম্পাদনা', () => { state.edit = item; render(); }),
          button('মুছুন', async () => {
            if (!confirm('এই নির্দেশনাটি মুছে ফেলবেন?')) return;
            await api('admin/guidance/' + item.id, 'DELETE');
            await openAdmin();
          }))))));
}
function render() {
  root.replaceChildren(
    el('header', {class: 'topbar'}, brand(),
      state.user ? el('div', {class: 'top-actions'},
        state.user.role === 'admin' && button(state.page === 'admin' ? 'স্টুডিও' : 'AI শেখান', async () => {
          if (state.page === 'admin') { state.page = 'studio'; render(); }
          else await openAdmin();
        }, '', state.busy),
        el('span', {class: 'email'}, state.user.email),
        button('লগআউট', async () => {
          await api('auth/logout', 'POST', {});
          Object.assign(state, {user: null, projects: [], project: null, file: null, proposals: [],
            guidance: [], draft: '', invite: '', edit: null, manual: false, mode: 'login'});
          render();
        }, '', state.busy))
      : el('span', {class: 'local-label'}, 'WebGPU · স্থানীয় AI')),
    el('div', {id: 'notice', class: 'notice', role: 'status'}),
    state.user ? el('div', {class: 'workspace'}, sidebar(), state.page === 'admin' ? admin() : studio()) : auth());
  const conversation = document.querySelector('.conversation');
  if (conversation) conversation.scrollTop = conversation.scrollHeight;
}
render();
fetch('/api/auth/me').then(async response => {
  if (response.ok) await signedIn(await response.json());
  else if (response.status !== 401) flash('সেশন যাচাই করা যায়নি।', true);
}).catch(error => flash(error.message, true));
