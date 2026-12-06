import { BALANCED_VOLUME_VERSION } from '../utils/scienceBalanced';
import { SCIENCE_REFERENCE_VERSION, FEMALE_SCIENCE_VERSION } from '../utils/scienceReferences';
import { useEffect } from 'react';
import { useScienceStore } from '../store/scienceContext';

export function useScienceAllocationPolicy(now) {
  const program = useScienceStore(s => s.scienceState?.program);
  const gender = useScienceStore(s => s.scienceState?.profile?.gender);
  const goal = useScienceStore(s => s.scienceState?.profile?.goal);
  const adoptBalanced = useScienceStore(s => s.adoptBalancedScienceVolume);
  const adoptFemale = useScienceStore(s => s.adoptFemaleSciencePolicy);
  const update = useScienceStore(s => s.updateScienceVolumeReferences);
  const applyGender = useScienceStore(s => s.applyScienceGenderPolicy);
  useEffect(() => {
    if (gender === 'male' && program?.targets?.Glutei != null) applyGender();
    if (['active','pending'].includes(program?.status) && program.startingDoseVersion !== SCIENCE_REFERENCE_VERSION) update(now);
    if (gender === 'female' && ['active','pending'].includes(program?.status) && program.femaleScienceVersion !== FEMALE_SCIENCE_VERSION) adoptFemale(now);
    if (goal === 'balanced' && ['active', 'pending'].includes(program?.status) && program.balancedVolumeVersion !== BALANCED_VOLUME_VERSION) adoptBalanced(now);
  }, [goal, adoptBalanced, adoptFemale, program?.balancedVolumeVersion, program?.femaleScienceVersion, program?.id, program?.status, program?.startingDoseVersion, program?.targets?.Glutei, gender, applyGender, update, now]);
}
