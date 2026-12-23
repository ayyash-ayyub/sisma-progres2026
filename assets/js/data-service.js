import { db } from './firebase-config.js';
import {
  collection, getDocs, doc, getDoc, setDoc, deleteDoc, onSnapshot
} from "https://www.gstatic.com/firebasejs/10.13.2/firebase-firestore.js";

const LEGACY_PROJECT_ID = 'p2026';

function withFallbackProjects(projects, legacyMeta) {
  if (projects.length) return projects;
  return [{
    id: LEGACY_PROJECT_ID,
    project: (legacyMeta && legacyMeta.project) || 'SISMA',
    startDate: (legacyMeta && legacyMeta.startDate) || '',
    deadline: (legacyMeta && legacyMeta.deadline) || '',
    lastUpdated: (legacyMeta && legacyMeta.lastUpdated) || ''
  }];
}

function withFallbackModules(modules, fallbackProjectId) {
  return modules.map(m => m.projectId ? m : { ...m, projectId: fallbackProjectId });
}

export async function fetchAllData() {
  const projectsSnap = await getDocs(collection(db, 'projects'));
  let projects = projectsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
  const modulesSnap = await getDocs(collection(db, 'modules'));
  const modules = modulesSnap.docs.map(d => ({ id: d.id, ...d.data() }));

  if (!projects.length) {
    const legacySnap = await getDoc(doc(db, 'config', 'meta'));
    const legacyMeta = legacySnap.exists() ? legacySnap.data() : null;
    projects = withFallbackProjects([], legacyMeta);
    try {
      // Migrasi satu kali: simpan proyek legacy supaya tidak hilang setelah refresh.
      await setDoc(doc(db, 'projects', projects[0].id), projects[0]);
    } catch (e) {
      // Gagal menulis (mis. rule Firestore belum mengizinkan koleksi "projects")
      // jangan sampai modul yang sudah berhasil diambil ikut hilang dari tampilan.
    }
  }

  return { projects, modules: withFallbackModules(modules, projects[0].id) };
}

export function subscribeToData(onData, onError) {
  let projects = [];
  let modules = [];
  let legacyMeta = null;
  let projectsLoaded = false;
  let modulesLoaded = false;
  let legacyLoaded = false;

  const emit = () => {
    if (!projectsLoaded || !modulesLoaded || !legacyLoaded) return;
    const finalProjects = withFallbackProjects(projects, legacyMeta);
    onData({ projects: finalProjects, modules: withFallbackModules(modules, finalProjects[0].id) });
  };

  const unsubProjects = onSnapshot(
    collection(db, 'projects'),
    (snap) => {
      projects = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      projectsLoaded = true;
      emit();
    },
    (err) => { if (onError) onError(err); }
  );

  const unsubModules = onSnapshot(
    collection(db, 'modules'),
    (snap) => {
      modules = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      modulesLoaded = true;
      emit();
    },
    (err) => { if (onError) onError(err); }
  );

  const unsubLegacy = onSnapshot(
    doc(db, 'config', 'meta'),
    (snap) => {
      legacyMeta = snap.exists() ? snap.data() : null;
      legacyLoaded = true;
      emit();
    },
    () => { legacyLoaded = true; emit(); }
  );

  return () => { unsubProjects(); unsubModules(); unsubLegacy(); };
}

export async function saveProject(project) {
  const { id, ...fields } = project;
  await setDoc(doc(db, 'projects', id), fields, { merge: true });
}

export async function deleteProject(id) {
  await deleteDoc(doc(db, 'projects', id));
}

export async function saveModule(mod) {
  const { id, ...fields } = mod;
  await setDoc(doc(db, 'modules', id), fields);
}

export async function deleteModule(id) {
  await deleteDoc(doc(db, 'modules', id));
}
