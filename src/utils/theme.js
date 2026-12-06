export const SCIENCE_GLOWS = [
  { id:'gold', name:'Oro', rgb:'230, 207, 0' },
  { id:'blue', name:'Azzurro', rgb:'0, 180, 230' },
  { id:'purple', name:'Viola', rgb:'168, 85, 247' },
  { id:'pink', name:'Rosa', rgb:'236, 72, 153' },
  { id:'green', name:'Verde', rgb:'48, 209, 88' },
];
const mixHex = (a, b, t) => `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
export function scienceIntensityColors(glowId) {
  const glow = SCIENCE_GLOWS.find(g => g.id === glowId) || SCIENCE_GLOWS[0];
  const rgb = glow.rgb.split(',').map(n => Number(n.trim()));
  return [
    ...[0.34, 0.54, 0.76, 1.0].map(t => mixHex([10, 10, 10], rgb, t)),
    mixHex(rgb, [255, 255, 255], 0.28),
  ];
}
export const THEMES = ['og', 'science-v3'];
// Bumped for the release that offers the choice to existing users too.
export const THEME_SELECTION_VERSION = 2;
export const hasCurrentThemeChoice = saved => Boolean(saved?.themeChosen && saved.themeChoiceVersion === THEME_SELECTION_VERSION);
export function themePreferences(saved) {
  if (!saved) return { theme: 'science-v3', themeChosen: false, themeChoiceVersion:0, scienceGlow:'gold' };
  return { theme: THEMES.includes(saved.theme) ? saved.theme : 'science-v3', themeChosen: hasCurrentThemeChoice(saved), themeChoiceVersion: saved.themeChoiceVersion || 0, scienceGlow:SCIENCE_GLOWS.some(g=>g.id===saved.scienceGlow) ? saved.scienceGlow : 'gold' };
}
export function bindTheme(store, element = document.documentElement) {
  const apply = () => { const prefs=themePreferences(store.getState()); element.dataset.theme=prefs.theme; element.dataset.scienceGlow=prefs.scienceGlow; };
  apply();
  return store.subscribe((state, previous) => { if (state.theme !== previous.theme || state.scienceGlow !== previous.scienceGlow) apply(); });
}
