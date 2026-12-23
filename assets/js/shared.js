const STATUS_META = {
  bispro_tidak_lengkap: {
    label: 'Bispro Tidak Lengkap/Belum Ada',
    dot: 'bg-red-600',
    badge: 'bg-white text-red-600 border-2 border-black font-bold',
    order: -1
  },
  ditunda_tahun_depan: {
    label: 'Ditunda ke Tahun Depan',
    dot: 'bg-amber-500',
    badge: 'bg-white text-amber-700 border-2 border-black font-bold',
    order: -1
  },
  selesai: {
    label: 'Selesai',
    dot: 'bg-black',
    badge: 'bg-black text-white border-2 border-black',
    order: 4
  },
  lebih_80: {
    label: '>80%',
    dot: 'bg-green-500',
    badge: 'bg-white text-green-700 border-2 border-black font-bold',
    order: 3
  },
  sedang: {
    label: 'Sedang Dikerjakan',
    dot: 'bg-black',
    badge: 'bg-white text-black border-2 border-black',
    order: 2
  },
  lewat_batas: {
    label: 'Lewat Batas Waktu',
    dot: 'bg-black',
    badge: 'bg-white text-black border-2 border-black font-bold underline underline-offset-2',
    order: 1
  },
  belum_mulai: {
    label: 'Belum Mulai',
    dot: 'bg-slate-300',
    badge: 'bg-white text-slate-400 border border-slate-300',
    order: 0
  }
};

const FEATURE_PROGRESS_WEIGHT = {
  selesai: 1,
  lebih_80: 0.8,
  sedang: 0.5,
  lewat_batas: 0.5,
  belum_mulai: 0
};

// Status manual untuk modul: progres dipaksa minimal 80% (bukan dihitung dari fitur)
const MODULE_STATUS_MIN_PROGRESS = {
  selesai: 100,
  lebih_80: 80
};

function statusMeta(status) {
  return STATUS_META[status] || STATUS_META.belum_mulai;
}

function featureWeight(status) {
  return FEATURE_PROGRESS_WEIGHT[status] ?? 0;
}

function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00');
  if (isNaN(d)) return iso;
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

function daysBetween(fromIso, toIso) {
  const a = new Date(fromIso + 'T00:00:00');
  const b = new Date(toIso + 'T00:00:00');
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

function todayIso() {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function calcModuleProgress(mod) {
  if (mod.status === 'bispro_tidak_lengkap') return 0;
  // Fitur yang ditunda ke tahun depan bukan lagi target tahun ini — dikeluarkan dari rata-rata progres modul
  const features = (mod.features || []).filter(f => f.status !== 'ditunda_tahun_depan');
  const fromFeatures = features.length
    ? Math.round((features.reduce((total, f) => total + featureWeight(f.status), 0) / features.length) * 100)
    : 0;
  const minForStatus = MODULE_STATUS_MIN_PROGRESS[mod.status];
  return minForStatus !== undefined ? Math.max(fromFeatures, minForStatus) : fromFeatures;
}

// Modul dengan bisnis proses belum lengkap/ada dikeluarkan dari rata-rata progres keseluruhan
function calcProgress(modules) {
  const counted = modules.filter(m => m.status !== 'bispro_tidak_lengkap');
  if (!counted.length) return 0;
  const sum = counted.reduce((total, m) => total + calcModuleProgress(m), 0);
  return Math.round(sum / counted.length);
}

function uid(prefix = 'm') {
  return prefix + Math.random().toString(36).slice(2, 9);
}

// Tahun proyek diambil dari tanggal mulai (fallback ke batas akhir)
function projectYear(project) {
  const iso = (project && (project.startDate || project.deadline)) || '';
  const year = parseInt(iso.slice(0, 4), 10);
  return Number.isNaN(year) ? null : year;
}
