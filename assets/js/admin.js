import { auth } from './firebase-config.js';
import {
  onAuthStateChanged, signInWithEmailAndPassword, signOut
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-auth.js";
import { fetchAllData, saveProject, deleteProject, saveModule, deleteModule } from './data-service.js';

let draft = null;

function showLogin() {
  document.getElementById('loginScreen').classList.remove('hidden');
  document.getElementById('adminScreen').classList.add('hidden');
}

function showAdmin() {
  document.getElementById('loginScreen').classList.add('hidden');
  document.getElementById('adminScreen').classList.remove('hidden');
}

async function loadData() {
  try {
    draft = await fetchAllData();
  } catch (e) {
    draft = {
      projects: [{ id: uid('p'), project: 'SISMA', startDate: todayIso(), deadline: '2026-12-31', lastUpdated: todayIso() }],
      modules: []
    };
  }
  renderProjects();
}

function nextDefaultProjectYear() {
  const years = draft.projects.map(projectYear).filter(Boolean);
  const base = years.length ? Math.max(...years) : new Date().getFullYear();
  return base + 1;
}

function renderProjects() {
  const list = document.getElementById('projectList');
  list.innerHTML = '';
  draft.projects.forEach(proj => list.appendChild(buildProjectBlock(proj)));
}

function buildProjectBlock(proj) {
  const tpl = document.getElementById('projectTemplate');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.id = proj.id;

  const yearBadge = node.querySelector('[data-field="yearBadge"]');
  const projectInput = node.querySelector('[data-field="project"]');
  const startInput = node.querySelector('[data-field="startDate"]');
  const deadlineInput = node.querySelector('[data-field="deadline"]');

  function refreshBadge() {
    const year = projectYear(proj);
    yearBadge.textContent = year || '—';
  }

  projectInput.value = proj.project || '';
  startInput.value = proj.startDate || '';
  deadlineInput.value = proj.deadline || '';
  refreshBadge();

  [['project', projectInput], ['startDate', startInput], ['deadline', deadlineInput]].forEach(([field, el]) => {
    el.addEventListener('change', () => {
      proj[field] = el.value;
      refreshBadge();
      persistProject(proj);
    });
  });

  node.querySelector('[data-action="delete-project"]').addEventListener('click', async () => {
    const moduleCount = draft.modules.filter(m => m.projectId === proj.id).length;
    const warn = moduleCount
      ? `Hapus proyek "${proj.project || '(tanpa nama)'}" beserta ${moduleCount} modul di dalamnya?`
      : `Hapus proyek "${proj.project || '(tanpa nama)'}"?`;
    if (!confirm(warn)) return;
    try {
      const orphanModules = draft.modules.filter(m => m.projectId === proj.id);
      await Promise.all(orphanModules.map(m => deleteModule(m.id)));
      await deleteProject(proj.id);
      draft.modules = draft.modules.filter(m => m.projectId !== proj.id);
      draft.projects = draft.projects.filter(p => p.id !== proj.id);
      renderProjects();
      flashStatus('Proyek dihapus ✓');
    } catch (e) {
      flashStatus('Gagal menghapus — cek koneksi');
    }
  });

  const moduleList = node.querySelector('[data-field="moduleList"]');
  const moduleEmpty = node.querySelector('[data-field="moduleEmpty"]');

  function refreshModules() {
    moduleList.innerHTML = '';
    const mods = draft.modules.filter(m => m.projectId === proj.id);
    mods.forEach(mod => moduleList.appendChild(buildCard(mod)));
    moduleEmpty.classList.toggle('hidden', mods.length > 0);
  }
  refreshModules();

  node.querySelector('[data-action="add-module"]').addEventListener('click', () => {
    const mod = {
      id: uid(),
      projectId: proj.id,
      name: 'Modul Baru',
      features: [],
      status: 'belum_mulai',
      dueDate: proj.deadline || todayIso(),
      note: '',
      updatedAt: todayIso()
    };
    draft.modules.push(mod);
    persistModule(mod);
    refreshModules();
  });

  node._refreshModules = refreshModules;
  return node;
}

function buildCard(mod) {
  const tpl = document.getElementById('cardTemplate');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.id = mod.id;

  node.querySelector('[data-field="name"]').value = mod.name || '';
  node.querySelector('[data-field="status"]').value = mod.status || 'belum_mulai';
  node.querySelector('[data-field="dueDate"]').value = mod.dueDate || '';
  node.querySelector('[data-field="note"]').value = mod.note || '';
  node.querySelector('[data-field="updatedAtLabel"]').textContent = formatDate(mod.updatedAt);

  node.querySelectorAll('[data-field]').forEach(el => {
    const field = el.dataset.field;
    if (!field || field === 'updatedAtLabel' || field === 'featureList' || field === 'featureEmpty') return;
    el.addEventListener('change', () => onFieldChange(mod.id, el));
  });

  node.querySelector('[data-action="delete"]').addEventListener('click', async () => {
    if (!confirm(`Hapus modul "${mod.name || '(tanpa nama)'}"?`)) return;
    try {
      await deleteModule(mod.id);
      draft.modules = draft.modules.filter(m => m.id !== mod.id);
      renderProjects();
      flashStatus('Modul dihapus ✓');
    } catch (e) {
      flashStatus('Gagal menghapus — cek koneksi');
    }
  });

  const featureList = node.querySelector('[data-field="featureList"]');
  const featureEmpty = node.querySelector('[data-field="featureEmpty"]');
  const updatedAtLabel = node.querySelector('[data-field="updatedAtLabel"]');

  function refreshFeatures() {
    featureList.innerHTML = '';
    (mod.features || []).forEach(f => featureList.appendChild(buildFeatureRow(mod, f, refreshFeatures, updatedAtLabel)));
    featureEmpty.classList.toggle('hidden', (mod.features || []).length > 0);
  }
  refreshFeatures();

  node.querySelector('[data-action="add-feature"]').addEventListener('click', () => {
    if (!mod.features) mod.features = [];
    mod.features.push({ id: uid('f'), name: '', status: 'belum_mulai', updatedAt: todayIso() });
    persistModule(mod);
    updatedAtLabel.textContent = formatDate(mod.updatedAt);
    refreshFeatures();
  });

  return node;
}

function buildFeatureRow(mod, feature, refreshFeatures, updatedAtLabel) {
  const tpl = document.getElementById('featureTemplate');
  const node = tpl.content.firstElementChild.cloneNode(true);
  node.dataset.featureId = feature.id;

  node.querySelector('[data-feature-field="name"]').value = feature.name || '';
  node.querySelector('[data-feature-field="status"]').value = feature.status || 'belum_mulai';

  node.querySelectorAll('[data-feature-field]').forEach(el => {
    el.addEventListener('change', () => {
      feature[el.dataset.featureField] = el.value;
      feature.updatedAt = todayIso();
      persistModule(mod);
      updatedAtLabel.textContent = formatDate(mod.updatedAt);
    });
  });

  node.querySelector('[data-feature-action="delete"]').addEventListener('click', () => {
    mod.features = mod.features.filter(f => f.id !== feature.id);
    persistModule(mod);
    updatedAtLabel.textContent = formatDate(mod.updatedAt);
    refreshFeatures();
  });

  return node;
}

function onFieldChange(id, el) {
  const mod = draft.modules.find(m => m.id === id);
  if (!mod) return;
  mod[el.dataset.field] = el.value;
  persistModule(mod);
  const card = el.closest('.module-card');
  card.querySelector('[data-field="updatedAtLabel"]').textContent = formatDate(mod.updatedAt);
}

async function persistModule(mod) {
  mod.updatedAt = todayIso();
  try {
    await saveModule(mod);
    flashStatus('Tersimpan ✓');
  } catch (e) {
    flashStatus('Gagal menyimpan — cek koneksi');
  }
}

async function persistProject(proj) {
  proj.lastUpdated = todayIso();
  try {
    await saveProject(proj);
    flashStatus('Tersimpan ✓');
  } catch (e) {
    flashStatus('Gagal menyimpan — cek koneksi');
  }
}

function flashStatus(text) {
  const el = document.getElementById('statusMsg');
  el.textContent = text;
  clearTimeout(flashStatus._t);
  flashStatus._t = setTimeout(() => { el.textContent = ''; }, 1500);
}

function setupToolbar() {
  document.getElementById('btnAddProject').addEventListener('click', () => {
    const year = nextDefaultProjectYear();
    const proj = {
      id: uid('p'),
      project: 'Proyek Baru',
      startDate: `${year}-01-01`,
      deadline: `${year}-12-31`,
      lastUpdated: todayIso()
    };
    draft.projects.push(proj);
    persistProject(proj);
    renderProjects();
  });

  document.getElementById('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'data.json';
    a.click();
    URL.revokeObjectURL(url);
    flashStatus('data.json terunduh (backup)');
  });

  document.getElementById('btnReload').addEventListener('click', async () => {
    await loadData();
    flashStatus('Dimuat ulang dari Firestore ✓');
  });

  document.getElementById('btnLogout').addEventListener('click', () => signOut(auth));
}

function setupLogin() {
  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value;
    const password = document.getElementById('loginPassword').value;
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (err) {
      errEl.textContent = 'Login gagal: email atau password salah.';
    }
  });
}

let bound = false;

onAuthStateChanged(auth, async (user) => {
  if (user) {
    showAdmin();
    await loadData();
    if (!bound) {
      setupToolbar();
      bound = true;
    }
  } else {
    showLogin();
  }
});

setupLogin();
