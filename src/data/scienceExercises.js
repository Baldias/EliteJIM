import { normalizeName } from './exercises';

/**
 * Evidence-based exercise tier metadata grounded in Jeff Nippard's science-based
 * tier lists, Renaissance Periodization (Stimulus-to-Fatigue Ratio), and
 * peer-reviewed stretch-mediated hypertrophy studies (Maeo et al. 2021/2023,
 * Pedrosa et al. 2023, Kassiano et al. 2023, Zabaleta-Korta et al.).
 *
 * `role`: 'stretch' | 'compound' | 'shortened' | 'isolation' — used to build
 * biomechanically balanced auto-filled selections per muscle.
 */
export const TIER_RANK = { 'S+': 0, S: 1, A: 2, B: 3 };

export const SCIENCE_EXERCISE_META = {
  // --- GLUTEI ---
  'affondi al multipower su rialzo (focus glutei)': {
    tier: 'S+',
    role: 'stretch',
    repRange: '8-12',
    restTime: 90,
    cue: 'Massimo stretch sotto carico e stabilità guidata (Nippard S+)',
  },
  'affondi camminati manubri (focus glutei)': {
    tier: 'S+',
    role: 'stretch',
    repRange: '10-12',
    restTime: 90,
    cue: 'Passo lungo, massimo allungamento e ROM completo (Nippard S+)',
  },
  'abductor machine': {
    tier: 'S',
    role: 'isolation',
    repRange: '12-20',
    restTime: 60,
    cue: 'Bersaglio diretto per gluteo medio e minimo ad alto SFR (Nippard S)',
  },
  'hyperextension 45° (focus glutei)': {
    tier: 'S',
    role: 'stretch',
    repRange: '10-15',
    restTime: 75,
    cue: 'Tensione elevata in allungamento con bassa fatica spinale (Nippard S)',
  },
  'bulgarian split squat (focus glutei)': {
    tier: 'S',
    role: 'stretch',
    repRange: '8-12',
    restTime: 90,
    cue: 'Busto inclinato in avanti per massimo reclutamento del grande gluteo (RP)',
  },
  'hip thrust alla macchina': {
    tier: 'S',
    role: 'shortened',
    repRange: '8-12',
    restTime: 90,
    cue: 'Picco di tensione in massimo accorciamento e setup immediato (Contreras / RP)',
  },
  'hip thrust': {
    tier: 'A',
    role: 'shortened',
    repRange: '8-12',
    restTime: 105,
    cue: 'Massimo picco di contrazione in estensione d’anca (Contreras)',
  },
  'step up alto (focus glutei)': {
    tier: 'A',
    role: 'compound',
    repRange: '10-12',
    restTime: 75,
    cue: 'Flessione profonda d’anca unilaterale (Nippard A+)',
  },
  'slanci ai cavi': {
    tier: 'A',
    role: 'isolation',
    repRange: '12-20',
    restTime: 60,
    cue: 'Rifinitura metabolica con bassissima fatica sistemica (RP)',
  },

  // --- QUADRICIPITI ---
  'hack squat': {
    tier: 'S+',
    role: 'compound',
    repRange: '6-10',
    restTime: 120,
    cue: 'Massima flessione del ginocchio e zero fatica lombare (Nippard S+)',
  },
  'pendulum squat': {
    tier: 'S+',
    role: 'compound',
    repRange: '6-10',
    restTime: 120,
    cue: 'Curva di resistenza ideale in massimo allungamento (Nippard S+)',
  },
  'leg extension': {
    tier: 'S+',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: 'Essenziale per il retto femorale, non stimolato appieno dagli squat (Nippard S+)',
  },
  'bulgarian split squat': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Alto stimolo unilaterale in allungamento profondo (Nippard S)',
  },
  'leg press 45°': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 120,
    cue: 'Alto carico meccanico stabile e sicuro fino a 0-1 RIR (RP)',
  },
  'squat con bilanciere': {
    tier: 'A',
    role: 'compound',
    repRange: '6-8',
    restTime: 150,
    cue: 'Grande costruttore globale, ma più fatica assiale delle macchine (Nippard A)',
  },

  // --- FEMORALI ---
  'leg curl seduto': {
    tier: 'S+',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: '+55% ipertrofia rispetto a sdraiato grazie al pre-stretch d’anca (Maeo 2021 · Nippard S+)',
  },
  'stacchi rumeni (rdl)': {
    tier: 'S+',
    role: 'stretch',
    repRange: '6-10',
    restTime: 120,
    cue: 'Sovraccarico pesante in massimo allungamento della catena posteriore (Nippard S+)',
  },
  'leg curl': {
    tier: 'S',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: 'Flessione diretta del ginocchio per il capo breve del bicipite femorale',
  },
  'leg curl sdraiato': {
    tier: 'A',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: 'Ottimo complemento in accorciamento per i femorali',
  },
  'good morning': {
    tier: 'A',
    role: 'stretch',
    repRange: '8-12',
    restTime: 120,
    cue: 'Forte tensione in allungamento su femorali e glutei',
  },

  // --- ADDUTTORI ---
  'adductor machine': {
    tier: 'S+',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Tensione stabile in massimo allungamento dell’interno coscia (RP)',
  },

  // --- DORSO ---
  'chest-supported row (rematore con supporto)': {
    tier: 'S+',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Elimina la fatica lombare e massimizza lo stimolo dorsale (Nippard S+)',
  },
  'lat machine avanti': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Trazione verticale stabile con ottimo stretch del gran dorsale (Nippard S)',
  },
  'lat machine presa stretta': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Allinea le fibre dei dorsali inferiori in pieno allungamento (Nippard S)',
  },
  'pulley basso': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Tensione continua su centro schiena e gran dorsale (Nippard S)',
  },
  'pulley basso singolo': {
    tier: 'S',
    role: 'compound',
    repRange: '10-12',
    restTime: 75,
    cue: 'Allineamento unilaterale perfetto del gran dorsale (Nippard S)',
  },
  'pullover ai cavi': {
    tier: 'S',
    role: 'isolation',
    repRange: '12-15',
    restTime: 60,
    cue: 'Isola il gran dorsale in allungamento senza affaticare i bicipiti (Nippard S)',
  },
  'trazioni alla sbarra (pull-up)': {
    tier: 'A',
    role: 'compound',
    repRange: '6-10',
    restTime: 120,
    cue: 'Ottima trazione verticale a corpo libero (Nippard A)',
  },
  'rematore manubrio': {
    tier: 'A',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Buon ROM unilaterale con supporto su panca',
  },

  // --- PETTO ---
  'chest press': {
    tier: 'S+',
    role: 'compound',
    repRange: '8-12',
    restTime: 105,
    cue: 'Stabilità massima e tensione uniforme fino a cedimento sicuro (Nippard S+)',
  },
  'chest press inclinata': {
    tier: 'S+',
    role: 'compound',
    repRange: '8-12',
    restTime: 105,
    cue: 'Focus fasci clavicolari con stabilità da macchina (Nippard S+)',
  },
  'croci ai cavi': {
    tier: 'S',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: 'Resistenza costante in massimo allungamento pettorale (Nippard S)',
  },
  'spinte manubri panca inclinata': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 105,
    cue: 'Profondo stretch dei fasci alti del petto (Nippard S)',
  },
  'panca inclinata multipower': {
    tier: 'S',
    role: 'compound',
    repRange: '6-10',
    restTime: 120,
    cue: 'Guida fissa che elimina il limite dell’equilibrio (Nippard S)',
  },
  'pectoral machine': {
    tier: 'A',
    role: 'isolation',
    repRange: '10-15',
    restTime: 75,
    cue: 'Isolamento stabile a basso sforzo articolare (Nippard A)',
  },
  'panca piana bilanciere': {
    tier: 'A',
    role: 'compound',
    repRange: '6-8',
    restTime: 150,
    cue: 'Classico multiarticolare pesante per forza e massa (Nippard A)',
  },

  // --- SPALLE ---
  'alzate laterali ai cavi': {
    tier: 'S+',
    role: 'isolation',
    repRange: '12-16',
    restTime: 60,
    cue: 'Tensione già in allungamento a differenza dei manubri (Nippard S+)',
  },
  'reverse fly alla macchina': {
    tier: 'S',
    role: 'isolation',
    repRange: '12-16',
    restTime: 60,
    cue: 'Isolamento stabile per deltoide posteriore e postura (Nippard S)',
  },
  'face pull ai cavi': {
    tier: 'S',
    role: 'isolation',
    repRange: '12-16',
    restTime: 60,
    cue: 'Deltoidi posteriori e salute della cuffia dei rotatori (Nippard S)',
  },
  'shoulder press alla macchina': {
    tier: 'S',
    role: 'compound',
    repRange: '8-12',
    restTime: 90,
    cue: 'Spinta verticale stabile senza fatica di stabilizzazione (Nippard S)',
    femaleTier: 'A',
  },
  'alzate laterali manubri': {
    tier: 'A',
    role: 'isolation',
    repRange: '12-18',
    restTime: 60,
    cue: 'Semplice ed efficace per il deltoide laterale (Nippard A)',
  },

  // --- BICIPITI ---
  'bayesian curl al cavo': {
    tier: 'S+',
    role: 'stretch',
    repRange: '10-15',
    restTime: 60,
    cue: 'Spalla in estensione: massima tensione in allungamento (Nippard S+)',
  },
  'curl manubri panca inclinata': {
    tier: 'S',
    role: 'stretch',
    repRange: '10-12',
    restTime: 75,
    cue: 'Enfasi sul capo lungo del bicipite in allungamento (Nippard S)',
  },
  'curl alla panca scott': {
    tier: 'S',
    role: 'isolation',
    repRange: '8-12',
    restTime: 75,
    cue: 'Massima stabilità e tensione nei primi gradi di flessione (Pedrosa 2023 · Nippard S)',
  },
  'curl ai cavi': {
    tier: 'A',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Tensione costante lungo tutto il movimento',
  },
  'hammer curl': {
    tier: 'A',
    role: 'isolation',
    repRange: '10-12',
    restTime: 60,
    cue: 'Ottimo per brachiale e brachioradiale',
  },

  // --- TRICIPITI ---
  'estensioni ai cavi sopra la testa': {
    tier: 'S+',
    role: 'stretch',
    repRange: '10-15',
    restTime: 60,
    cue: '+40% crescita del capo lungo grazie allo stretch overhead (Maeo 2023 · Nippard S+)',
  },
  'pushdown tricipiti ai cavi': {
    tier: 'S',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Profilo stabile ideale per capo laterale e mediale (Nippard S)',
  },
  'pushdown corda': {
    tier: 'S',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Ottima estensione completa e comfort sui polsi (Nippard S)',
  },
  'estensioni dietro nuca manubrio': {
    tier: 'S',
    role: 'stretch',
    repRange: '10-12',
    restTime: 75,
    cue: 'Forte allungamento del capo lungo del tricipite (Nippard S)',
  },
  'skull crusher bilanciere ez': {
    tier: 'A',
    role: 'stretch',
    repRange: '8-12',
    restTime: 90,
    cue: 'Alto sovraccarico progressivo in allungamento',
  },

  // --- POLPACCI ---
  'calf raise in piedi': {
    tier: 'S+',
    role: 'stretch',
    repRange: '10-15',
    restTime: 60,
    cue: 'Ginocchio esteso: massimo stretch del gastrocnemio (Kassiano 2023 · Nippard S+)',
  },
  'calf raise alla pressa': {
    tier: 'S',
    role: 'stretch',
    repRange: '10-15',
    restTime: 60,
    cue: 'Gamba tesa, carico sicuro e zero fatica spinale (Nippard S)',
  },
  'calf raise seduto': {
    tier: 'A',
    role: 'isolation',
    repRange: '12-18',
    restTime: 60,
    cue: 'Isola il soleo a ginocchio flesso',
  },

  // --- ADDOME ---
  'crunch ai cavi (rope)': {
    tier: 'S+',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Sovraccarico progressivo reale sulla flessione spinale (Nippard S+)',
  },
  'leg raise in sospensione': {
    tier: 'S',
    role: 'isolation',
    repRange: '10-15',
    restTime: 60,
    cue: 'Flessione attiva del bacino su tutto il retto addominale (Nippard S)',
  },
  'ab roller': {
    tier: 'A',
    role: 'isolation',
    repRange: '8-15',
    restTime: 60,
    cue: 'Forte tensione eccentrica sul core anteriore',
  },
};

export function getScienceExerciseMeta(exerciseName, gender = 'unspecified') {
  const entry = SCIENCE_EXERCISE_META[normalizeName(exerciseName)];
  if (!entry) return null;
  const tier = gender === 'female' && entry.femaleTier ? entry.femaleTier : entry.tier;
  // Women recover slightly faster between sets (Hunter 2014; Ansdell 2020)
  const restTime = gender === 'female'
    ? Math.max(45, Math.round((entry.restTime * 0.85) / 15) * 15)
    : entry.restTime;
  return { ...entry, tier, restTime };
}

export function scienceTierRank(exerciseName, gender = 'unspecified') {
  const meta = getScienceExerciseMeta(exerciseName, gender);
  return meta ? (TIER_RANK[meta.tier] ?? 9) : 9;
}

/**
 * Picks a biomechanically balanced set of top science-tier exercises for a muscle
 * (e.g. combining stretch + shortened/abduction for glutes, or lateral + rear delts
 * for female shoulders) up to `count` exercises.
 */
export function getRecommendedExercisesForMuscle(muscle, allExercises = [], { gender = 'unspecified', count = 2 } = {}) {
  const pool = (allExercises || [])
    .filter(ex => ex.category === muscle)
    .map(ex => ({ ex, meta: getScienceExerciseMeta(ex.name, gender) }))
    .sort((a, b) =>
      (a.meta ? (TIER_RANK[a.meta.tier] ?? 9) : 9) - (b.meta ? (TIER_RANK[b.meta.tier] ?? 9) : 9) ||
      a.ex.name.localeCompare(b.ex.name)
    );

  if (count <= 0 || pool.length === 0) return [];

  // Prefer covering distinct biomechanical roles first (stretch / shortened / isolation / compound)
  const picked = [];
  const usedRoles = new Set();
  for (const item of pool) {
    if (picked.length >= count) break;
    const role = item.meta?.role;
    if (role && !usedRoles.has(role)) {
      picked.push(item.ex.name);
      usedRoles.add(role);
    }
  }
  for (const item of pool) {
    if (picked.length >= count) break;
    if (!picked.includes(item.ex.name)) picked.push(item.ex.name);
  }
  return picked;
}
