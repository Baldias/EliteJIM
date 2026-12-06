// Coaching landmarks supplied as the product's reference table. These are
// starting estimates, not measured thresholds or trial-validated prescriptions.
// Shoulders remain one district; the rear/side row guides its direct work.
export const SCIENCE_REFERENCE_VERSION = 3;
export const FEMALE_SCIENCE_VERSION = 2;

export const SCIENCE_VOLUME_REFERENCES = {
  Petto: { mv:8, mev:10, mav:[12,20], mrv:22 },
  Dorso: { mv:8, mev:10, mav:[14,22], mrv:25 },
  Quadricipiti: { mv:6, mev:8, mav:[12,18], mrv:20 },
  Femorali: { mv:4, mev:6, mav:[10,16], mrv:20 },
  Glutei: { mv:0, mev:0, mav:[4,12], mrv:16 },
  // Adductors are absent from RP's published tables. Deep squats, lunges and
  // deadlifts already grow them about as much as the quads (Kubo 2019), so
  // like glutes direct work starts from MEV 0 and a low MAV. Product estimate.
  Adduttori: { mv:0, mev:0, mav:[4,12], mrv:16 },
  Polpacci: { mv:6, mev:8, mav:[12,16], mrv:20 },
  Spalle: { mv:0, mev:8, mav:[16,22], mrv:26 },
  Bicipiti: { mv:5, mev:8, mav:[14,20], mrv:26 },
  Tricipiti: { mv:4, mev:6, mav:[10,14], mrv:18 },
  Addome: { mv:0, mev:0, mav:[16,20], mrv:25 },
  // Optional districts not present in the supplied table: product defaults.
  Collo: { mv:0, mev:2, mav:[4,8], mrv:12 },
  Avambracci: { mv:0, mev:2, mav:[6,12], mrv:16 },
};

// Female-specific volume landmarks grounded in RP Female Physique / Wellness
// templates (Israetel), Contreras (Glute Lab), Nippard, Henselmans, Hunter (2014),
// Ansdell et al. (2020), and Pelland et al. (2026):
// - Beginners start at conservative MEV (e.g. Glutes 10, Quads 8, Hamstrings 6
//   at 0-1 RIR) due to high anabolic sensitivity and connective-tissue adaptation.
// - Intermediates and advanced lifters scale smoothly into higher MAV/MRV
//   ceilings (Glutes up to 24-32 sets/week) with a 5:1 accumulation-to-deload cycle.
export const SCIENCE_FEMALE_VOLUME_REFERENCES = {
  Glutei: { mv:6, mev:10, mav:[14,24], mrv:28 },
  Quadricipiti: { mv:6, mev:8, mav:[12,20], mrv:24 },
  Femorali: { mv:4, mev:6, mav:[10,18], mrv:22 },
  Adduttori: { mv:0, mev:4, mav:[8,16], mrv:20 },
  Dorso: { mv:6, mev:8, mav:[10,16], mrv:20 },
  Spalle: { mv:4, mev:6, mav:[8,14], mrv:18 },
  Addome: { mv:0, mev:4, mav:[6,12], mrv:16 },
  Polpacci: { mv:4, mev:4, mav:[6,10], mrv:14 },
  // Upper-body districts off by default for female profiles (opt-in via extras)
  Petto: { mv:0, mev:4, mav:[6,10], mrv:12 },
  Bicipiti: { mv:0, mev:4, mav:[6,10], mrv:14 },
  Tricipiti: { mv:0, mev:4, mav:[6,10], mrv:14 },
  Collo: { mv:0, mev:2, mav:[4,8], mrv:12 },
  Avambracci: { mv:0, mev:2, mav:[4,10], mrv:14 },
};

const FEMALE_HIGH_TOLERANCE_MUSCLES = new Set(['Glutei', 'Quadricipiti', 'Femorali', 'Adduttori']);

export function getScienceVolumeReferences(gender = 'unspecified') {
  return gender === 'female' ? SCIENCE_FEMALE_VOLUME_REFERENCES : SCIENCE_VOLUME_REFERENCES;
}

export function scienceReference(muscle, experience = 'beginner', gender = 'unspecified') {
  const table = getScienceVolumeReferences(gender);
  const row = table[muscle] || SCIENCE_VOLUME_REFERENCES[muscle];
  const level = experience === 'advanced' ? 2 : experience === 'intermediate' ? 1 : 0;

  if (gender === 'female') {
    const start = level === 0
      ? row.mev
      : level === 1
        ? Math.min(row.mav[0], row.mev + 2)
        : row.mav[0];
    const balancedStart = level === 0
      ? row.mev
      : level === 1
        ? row.mav[0]
        : Math.min(row.mav[1], row.mav[0] + 2);
    const mavTarget = level === 0
      ? Math.round(row.mav[0] + (row.mav[1] - row.mav[0]) * 0.2)
      : Math.round(row.mav[0] + (row.mav[1] - row.mav[0]) * level / 2);
    return {
      ...row,
      mavTarget,
      mrvEstimate: row.mrv + level * 2,
      start,
      balancedStart,
    };
  }

  return { ...row,
    // All levels share MEV. Experience selects a waypoint within MAV, and
    // modestly shifts the estimated ceiling above the table's open-ended MRV.
    mavTarget: Math.round(row.mav[0] + (row.mav[1] - row.mav[0]) * level / 2),
    mrvEstimate: row.mrv + level * 2,
    start: row.mev || (['Glutei', 'Adduttori'].includes(muscle) ? 4 : 6),
    balancedStart: row.mav[0],
  };
}

export function scienceGrowthStep(program, muscle, strongQuality = false, gender = 'unspecified') {
  const waypoint = program.landmarks[muscle]?.mavTarget ?? program.ceilings[muscle];
  const accumulationWeeks = Math.max(1, (program.plannedWeeks || 5) - 1);
  const remaining = Math.max(1, accumulationWeeks - program.currentWeek);
  const desired = Math.max(1, Math.ceil((waypoint - program.targets[muscle]) / remaining));
  const femaleLower = gender === 'female' && FEMALE_HIGH_TOLERANCE_MUSCLES.has(muscle);
  const cap = femaleLower ? (strongQuality ? 4 : 3) : (strongQuality ? 3 : 2);
  return Math.min(cap, desired);
}
