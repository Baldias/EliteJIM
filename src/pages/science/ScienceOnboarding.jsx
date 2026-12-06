import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, CalendarCheck, CalendarClock, History, Check, Dna, Layers, Sparkles, Target, TrendingUp } from 'lucide-react';
import { useScienceStore as useStore } from '../../store/scienceContext';
import { Sheet } from '../monitoring/Sheet';
import { ScienceSwitch } from '../../components/ScienceTraining';
import { activeMusclesForProfile, optionalMusclesForGender, createScienceProgram, emptyScienceState } from '../../utils/scienceV3';
import { scienceSessionSetLimit } from '../../utils/scienceBalanced';
import { getAllExercises } from '../../data/exercises';
import { getRecommendedExercisesForMuscle } from '../../data/scienceExercises';
import {
  buildSplitTemplates,
  getSplitsForDays,
  muscleExerciseBounds,
  rankExercisesForMuscle,
  splitMusclesForSplit,
} from '../../utils/splits';
import { useScienceClock } from '../../hooks/useScienceClock';
import CalendarDateField from '../../components/CalendarDateField';
import ScienceHistoryReview from './ScienceHistoryReview';
import { scienceBackfillWorkouts } from '../../utils/scienceBackfill';
import MicroLoading from '../../components/MicroLoading';
import { useMicroTransition } from '../../hooks/useMicroTransition';
import { localScienceDate, nextScienceMonday } from '../../utils/sciencePlanning';
import { locale, tr } from '../../i18n';
import '../../components/SplitBuilderModal.css';

const LEVELS = [
  ['beginner', 'Principiante', 'Mi alleno da meno di 1 anno regolarmente.'],
  ['intermediate', 'Intermedio', 'Mi alleno regolarmente da 1–3 anni.'],
  ['advanced', 'Avanzato', 'Mi alleno regolarmente da oltre 3 anni.'],
];

function buildDefaultExerciseSelection(split, muscles, allExercises, gender) {
  const result = {};
  for (const m of muscles) {
    const { min, max } = muscleExerciseBounds(m, gender);
    const dayCount = split.days.filter(d => d.muscles.includes(m)).length;
    const desired = gender === 'female' && m === 'Glutei'
      ? Math.min(max, Math.max(3, dayCount + 1))
      : Math.min(max, Math.max(min, m === 'Addome' || m === 'Adduttori' || m === 'Polpacci' ? 1 : 2));
    result[m] = getRecommendedExercisesForMuscle(m, allExercises, { gender, count: desired });
  }
  return result;
}

export default function ScienceSetup({ onStarted, onCancel, repeat = false }) {
  const transition = useMicroTransition(850);
  const science = useStore(s => s.scienceState);
  const previous = repeat ? null : science?.profile;
  const history = useStore(s => s.history);
  const legacy = useStore(s => s.scienceReport);
  const savedSex = useStore(s => s.nutritionGoals?.profile?.sex);
  const custom = useStore(s => s.customExercises);
  const overrides = useStore(s => s.exerciseOverrides);
  const createSplitTemplates = useStore(s => s.createSplitTemplates);
  const now = useScienceClock();
  const db = useMemo(() => getAllExercises(custom, overrides), [custom, overrides]);
  const start = useStore(s => repeat ? s.restartScienceV3 : s.startScienceV3);
  const [open, setOpen] = useState(repeat);
  const [dateChoice, setDateChoice] = useState('today');
  const [historicalRir, setHistoricalRir] = useState({});
  const [createSplit, setCreateSplit] = useState(false);
  const [splitId, setSplitId] = useState('');
  const [selectedByMuscle, setSelectedByMuscle] = useState({});
  const close = () => { if (!transition.busy) { setOpen(false); onCancel?.(); } };
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(() => ({
    experience: 'beginner',
    gender: ['male', 'female'].includes(legacy?.gender) ? legacy.gender : ['male', 'female'].includes(savedSex) ? savedSex : '',
    daysPerWeek: 4,
    minutesPerSession: 60,
    goal: 'balanced',
    priorities: [],
    optionalMuscles: [],
    useWeight: false,
    ...previous,
    startDate: localScienceDate(now),
  }));

  const isFemale = form.gender === 'female';
  const optionalList = useMemo(() => optionalMusclesForGender(form.gender), [form.gender]);
  const activeMuscles = useMemo(() => activeMusclesForProfile(form), [form]);
  const availableSplits = useMemo(() => getSplitsForDays(form.daysPerWeek, form.gender), [form.daysPerWeek, form.gender]);
  const selectedSplit = availableSplits.find(s => s.id === splitId) || availableSplits[0];
  const splitMuscles = useMemo(
    () => splitMusclesForSplit(selectedSplit, form.gender, activeMuscles),
    [selectedSplit, form.gender, activeMuscles]
  );

  const effectiveSelection = useMemo(() => {
    const defaults = buildDefaultExerciseSelection(selectedSplit, splitMuscles, db, form.gender);
    const out = {};
    for (const m of splitMuscles) {
      out[m] = Object.hasOwn(selectedByMuscle, m) ? selectedByMuscle[m] : defaults[m];
    }
    return out;
  }, [selectedSplit, splitMuscles, db, form.gender, selectedByMuscle]);

  const rankedByMuscle = useMemo(() => {
    const map = {};
    for (const m of splitMuscles) {
      map[m] = rankExercisesForMuscle(m, db, history, { gender: form.gender, preferScience: true });
    }
    return map;
  }, [splitMuscles, db, history, form.gender]);

  const splitValid = !createSplit || splitMuscles.every(m => {
    const { min, max } = muscleExerciseBounds(m, form.gender);
    const n = (effectiveSelection[m] || []).length;
    return n >= min && n <= max;
  });

  const field = (key, value) => setForm(f => {
    const next = { ...f, [key]: value };
    if (key === 'gender') {
      const allowedOpt = optionalMusclesForGender(value);
      next.optionalMuscles = (f.optionalMuscles || []).filter(m => allowedOpt.includes(m));
      if (value === 'male') next.priorities = (f.priorities || []).filter(m => m !== 'Glutei');
      setSelectedByMuscle({});
      setSplitId('');
    }
    if (key === 'daysPerWeek') setSplitId('');
    return next;
  });

  const toggle = (key, muscle, max) => setForm(f => {
    const removing = f[key].includes(muscle);
    const selection = removing ? f[key].filter(m => m !== muscle) : f[key].length < max ? [...f[key], muscle] : f[key];
    const next = { ...f, [key]: selection };
    if (key === 'optionalMuscles' && removing) next.priorities = f.priorities.filter(m => m !== muscle);
    return next;
  });

  const toggleSplitExercise = (muscle, name) => {
    const { max } = muscleExerciseBounds(muscle, form.gender);
    setSelectedByMuscle(prev => {
      const current = Object.hasOwn(prev, muscle) ? prev[muscle] : (effectiveSelection[muscle] || []);
      if (current.includes(name)) return { ...prev, [muscle]: current.filter(n => n !== name) };
      if (current.length >= max) return prev;
      return { ...prev, [muscle]: [...current, name] };
    });
  };

  const resetToScienceRecommended = () => {
    setSelectedByMuscle(buildDefaultExerciseSelection(selectedSplit, splitMuscles, db, form.gender));
  };

  const specialization = form.goal === 'specialization';
  const sessionLimit = scienceSessionSetLimit(form);
  const totalSteps = 9;
  const lastStep = totalSteps - 1;
  const valid = step === 0
    ? Boolean(form.gender)
    : step === 2
      ? Number(form.minutesPerSession) >= 15 && Number(form.minutesPerSession) <= 240
      : step === 7
        ? splitValid
        : ![4, lastStep].includes(step) || !specialization || form.priorities.length > 0;

  const preview = useMemo(() => createScienceProgram({
    ...form,
    priorities: form.goal === 'balanced' ? [] : form.priorities,
    startDate: new Date(`${form.startDate || localScienceDate(now)}T00:00:00`).getTime(),
    minutesPerSession: Math.min(240, Math.max(15, Math.round(Number(form.minutesPerSession) || 60))),
  }, history, db, science || emptyScienceState(), legacy, now).program, [form, history, db, science, legacy, now]);

  const selectedStart = new Date(`${form.startDate}T00:00:00`).getTime();
  const pastStart = form.startDate < localScienceDate(now);
  const previousWorkouts = useMemo(() => scienceBackfillWorkouts(history, db, science || emptyScienceState(), selectedStart, now), [history, db, science, selectedStart, now]);

  const titles = [
    tr('Da dove parti?'),
    tr('Quanti giorni ti alleni?'),
    tr('Quanto dura una seduta?'),
    tr('Qual è il tuo obiettivo?'),
    specialization ? tr('Su cosa vuoi puntare?') : isFemale ? tr('Focus Glutei, Gambe & Clessidra.') : tr('Crescita su tutto il corpo.'),
    tr('Quando cominciamo?'),
    tr('Vuoi aggiungere qualcosa?'),
    tr('Vuoi creare la tua Split scientifica?'),
    tr('Il tuo prossimo blocco.'),
  ];
  const subtitles = [
    tr('Scegli il livello che descrive il tuo allenamento attuale.'),
    tr('La tua disponibilità reale: adatteremo volume e split ai tuoi giorni.'),
    tr('Il tempo ci aiuta a proporti un volume gestibile.'),
    tr('Scegli la direzione del tuo prossimo mesociclo.'),
    specialization
      ? tr('Fino a tre priorità. Gli altri distretti partono dalla base di crescita. Nelle ultime due settimane potrai ridistribuirne parte del lavoro.')
      : isFemale
        ? tr('Volumi calibrati sulla fisiologia femminile (RP / Contreras): massimo focus su Glutei e Gambe, fino a 24 serie per seduta.')
        : tr('Partiamo dal MAV basso della tabella, adattato alle sedute disponibili: massimo 20 serie per seduta.'),
    tr('Il mesociclo segue settimane di calendario dalla data scelta.'),
    isFemale
      ? tr('Petto, bicipiti e tricipiti sono esclusi di default per concentrare tutto il recupero su glutei, gambe e schiena. Puoi aggiungerli qui.')
      : tr('Sono tutte opzioni facoltative.'),
    tr('Generiamo le schede sincronizzate con le tue serie settimanali, pre-selezionando gli esercizi Tier S+/S secondo la letteratura scientifica e Jeff Nippard.'),
    tr('Controlla la partenza prima di iniziare.'),
  ];

  const answers = (options, key) => (
    <div className="science-quiz-answers">
      {options.map(([id, label, description]) => (
        <button type="button" key={id} className={form[key] === id ? 'is-selected' : ''} aria-pressed={form[key] === id} onClick={() => field(key, id)}>
          <span>{tr(label)}{description && <small>{tr(description)}</small>}</span>
          <span className="science-answer-check">{form[key] === id && <Check size={15} />}</span>
        </button>
      ))}
    </div>
  );

  const finish = () => transition.run(() => {
    start({ ...form, historicalRir, startDate: new Date(`${form.startDate}T00:00:00`).getTime() }, now);
    if (createSplit && selectedSplit) {
      const built = buildSplitTemplates({
        split: selectedSplit,
        selectedByMuscle: effectiveSelection,
        allExercises: db,
        scienceSync: true,
        gender: form.gender,
        now,
      });
      createSplitTemplates?.(built, { archiveExisting: true });
    }
    setOpen(false);
    onStarted?.();
  });

  const optionalDescription = m => {
    if (isFemale && m === 'Adduttori') return tr('Consigliato per interno coscia e stabilità nelle gambe');
    if (isFemale && ['Petto', 'Bicipiti', 'Tricipiti'].includes(m)) return tr('Facoltativo: di default a 0 serie per dare priorità a glutei e gambe');
    return undefined;
  };

  return <>
    {!repeat && <section className="ej-card sv3-setup-intro">
      <span className="sv3-intro-icon"><Dna size={26} /></span>
      <p className="sv3-eyebrow">{tr('IL TUO PROSSIMO MESOCICLO')}</p>
      <h2>{tr('Sblocca il tuo potenziale.')}<br />{tr('E non tornerai più indietro.')}</h2>
      <p>{tr('Prova il coach di allenamento ingegnerizzato per raggiungere il tuo limite.')}</p>
      <div className="sv3-intro-facts"><span><Target size={15} /><strong>{tr('Fissa')}</strong><small>{tr('Obiettivi scientifici.')}</small></span><span><Layers size={15} /><strong>{tr('Sfida')}</strong><small>{tr('Il tuo limite.')}</small></span><span><TrendingUp size={15} /><strong>{tr('Cresci')}</strong><small>{tr('Come non mai')}</small></span></div>
      <button type="button" className="ej-btn ej-btn--primary sv3-start-quiz" onClick={() => { setStep(0); setOpen(true); }}>{tr('Crea il tuo programma')}<ArrowRight size={17} /></button>
      <small>{tr('Un breve quiz per scegliere il punto di partenza.')}</small>
    </section>}
    {open && <Sheet title={tr('Il tuo programma')} onClose={close} full footer={<div className="science-feedback-footer">
      <button type="button" className="science-feedback-skip" disabled={transition.busy} onClick={() => step > 0 ? setStep(s => s - 1) : close()}>{step > 0 ? <><ArrowLeft size={14} />{tr('Indietro')}</> : tr('Più tardi')}</button>
      <button type="button" className="ej-btn ej-btn--primary" disabled={transition.busy || !valid || !form.startDate} onClick={() => step < lastStep ? setStep(s => s + 1) : finish()}>{transition.busy ? tr('Preparo il programma…') : step === lastStep ? repeat ? tr('Conferma nuovo blocco') : tr('Inizia mesociclo') : tr('Continua')}{step === lastStep ? <Check size={16} /> : <ArrowRight size={16} />}</button>
    </div>}>
      {transition.error && <p role="alert">{transition.error}</p>}
      {transition.busy ? <MicroLoading title={repeat ? tr('Ricalcolo il tuo protocollo') : tr('Preparo il tuo primo mesociclo')} /> : <>
      <div className="science-quiz-topline"><span>{tr('Scienza')} · 0–1 RIR</span><span>{step + 1} / {totalSteps}</span></div>
      <div className="science-feedback-progress"><span style={{ width: `${(step + 1) / totalSteps * 100}%` }} /></div>
      <h3 className="science-quiz-question">{titles[step]}</h3><p className="science-sheet-intro">{subtitles[step]}</p>

      {step === 0 && <>{answers(LEVELS, 'experience')}<h4>{tr('Il tuo profilo')}</h4>{answers([
        ['male', 'Uomo', 'Volumi RP maschili; i glutei diretti sono esclusi dal budget.'],
        ['female', 'Donna', 'Fisiologia femminile: alto volume su glutei e gambe, schiena e clessidra, recupero adattato.'],
        ['unspecified', 'Preferisco non indicarlo', 'Include tutti i distretti con tabella standard.'],
      ], 'gender')}</>}

      {step === 1 && <div className="sv3-number-choices">{[1, 2, 3, 4, 5, 6, 7].map(n => <button type="button" key={n} aria-pressed={Number(form.daysPerWeek) === n} onClick={() => field('daysPerWeek', n)}><strong>{n}</strong><span>{n === 1 ? tr('giorno') : tr('giorni')}</span></button>)}</div>}

      {step === 2 && <><div className="sv3-duration-choices">{[30, 45, 60, 75, 90, 120].map(n => <button type="button" key={n} aria-pressed={Number(form.minutesPerSession) === n} onClick={() => field('minutesPerSession', n)}><strong>{n}</strong><span>{tr('minuti')}</span></button>)}</div><label className="sv3-quiz-field">{tr('Oppure indica i tuoi minuti')}<input aria-label={tr('Minuti personalizzati')} type="number" min="15" max="240" value={form.minutesPerSession} onChange={e => field('minutesPerSession', e.target.value)} /></label></>}

      {step === 3 && answers([
        ['balanced', isFemale ? 'Glutei, Gambe & Clessidra' : 'Crescita generale', isFemale ? 'Consigliata: massimo stimolo su glutei e gambe, dorso e spalle proporzionati.' : form.experience === 'beginner' ? 'Consigliata per il tuo livello.' : 'Facciamo crescere tutti i distretti.'],
        ['specialization', 'Priorità mirate', isFemale ? 'Specializzazione spinta su 1–3 muscoli (es. Glutei Max, Femorali, Quadricipiti).' : 'Concentriamo il lavoro su alcuni muscoli.'],
      ], 'goal')}

      {step === 4 && (specialization ? <>
        <div className="sv3-priority-picker">{activeMuscles.map(m => <button type="button" key={m} aria-pressed={form.priorities.includes(m)} disabled={!form.priorities.includes(m) && form.priorities.length >= 3} onClick={() => toggle('priorities', m, 3)}><span>{tr(m)}</span>{form.priorities.includes(m) ? <Check size={15} /> : <span className="sv3-priority-circle" />}</button>)}</div>
        <p className="sv3-quiz-note">{tr('{n} / 3 selezionate', { n: form.priorities.length })}</p>
      </> : <div className="sv3-balanced-list">{activeMuscles.map(m => <span key={m}><Check size={13} />{tr(m)}</span>)}</div>)}

      {step === 5 && <>
        <div className="science-quiz-answers sv3-date-choices">{[
          ['today', 'Oggi', 'Partiamo subito.', CalendarCheck],
          ['monday', 'Prossimo lunedì', new Date(`${nextScienceMonday(now)}T00:00:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }), CalendarClock],
          ['past', 'Ho già iniziato', 'Scegli un giorno passato e includi le serie già fatte.', History],
          ['custom', 'Un giorno specifico', 'Una data passata o futura.', CalendarDays],
        ].map(([id, label, description, icon]) => { const Icon = icon; return <button type="button" key={id} aria-pressed={dateChoice === id} className={dateChoice === id ? 'is-selected' : ''} onClick={() => { setDateChoice(id); if (id === 'past' && form.startDate > localScienceDate(now)) field('startDate', localScienceDate(now)); if (id === 'today' || id === 'monday') field('startDate', id === 'today' ? localScienceDate(now) : nextScienceMonday(now)); }}><Icon size={21} /><span>{tr(label)}<small>{tr(description)}</small></span><span className="science-answer-check">{dateChoice === id && <Check size={15} />}</span></button>; })}</div>
        {['custom', 'past'].includes(dateChoice) && <CalendarDateField value={form.startDate} max={dateChoice === 'past' ? localScienceDate(now) : undefined} onChange={value => field('startDate', value)} />}
        {pastStart && <p className="sv3-quiz-note">{tr('Includiamo le serie registrate da questa data. Le serie contano anche senza RIR; puoi aggiungere lo sforzo nel riepilogo finale. Se sono già passati sette giorni, la prima settimana resta aperta finché scegli tu di avanzare.')}</p>}
      </>}

      {step === 6 && <div className="sv3-extras">
        {optionalList.map(m => (
          <ScienceSwitch
            key={m}
            label={tr('Allena anche {muscle}', { muscle: tr(m).toLowerCase() })}
            description={optionalDescription(m)}
            checked={form.optionalMuscles.includes(m)}
            onChange={() => toggle('optionalMuscles', m, optionalList.length)}
          />
        ))}
        <ScienceSwitch label={tr('Tendenza del peso')} description={tr('Usa le pesate del Diario come contesto per la massa')} checked={form.useWeight} onChange={value => field('useWeight', value)} />
      </div>}

      {step === 7 && <>
        <div className="science-quiz-answers">
          <button type="button" className={createSplit ? 'is-selected' : ''} aria-pressed={createSplit} onClick={() => setCreateSplit(true)}>
            <span>{tr('Sì, crea la mia split scientifica')}<small>{tr('Schede pronte sincronizzate con Scienza + esercizi Tier S+/S (Jeff Nippard & studi).')}</small></span>
            <span className="science-answer-check">{createSplit && <Check size={15} />}</span>
          </button>
          <button type="button" className={!createSplit ? 'is-selected' : ''} aria-pressed={!createSplit} onClick={() => setCreateSplit(false)}>
            <span>{tr('No, tengo le mie schede attuali')}<small>{tr('Puoi sempre creare la split più avanti dalla Home.')}</small></span>
            <span className="science-answer-check">{!createSplit && <Check size={15} />}</span>
          </button>
        </div>

        {createSplit && <div className="sv3-quiz-split-wrap">
          <div className="sv3-quiz-split-head">
            <h4>{tr('Split consigliata ({n} giorni)', { n: Math.min(6, Math.max(2, Number(form.daysPerWeek) || 4)) })}</h4>
          </div>
          <div className="sp-splits">
            {availableSplits.map(s => {
              const active = selectedSplit.id === s.id;
              return (
                <button key={s.id} type="button" aria-pressed={active} className={`sp-split-card ${active ? 'is-active' : ''}`} onClick={() => { setSplitId(s.id); setSelectedByMuscle({}); }}>
                  <div className="sp-split-top">
                    <div className="sp-split-title">
                      <strong>{tr(s.name)}</strong>
                      <span>{tr(s.subtitle)}</span>
                    </div>
                    <span className={`sp-radio ${active ? 'is-active' : ''}`}>{active && <Check size={13} strokeWidth={3} />}</span>
                  </div>
                  <div className="sp-split-days">
                    {s.days.map((day, idx) => <span key={`${s.id}-${idx}`} className="sp-day-pill">{day.name}</span>)}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="sv3-quiz-split-head">
            <h4>{tr('Esercizi consigliati (Tier S+ / S)')}</h4>
            <button type="button" className="sp-auto-btn" onClick={resetToScienceRecommended}>
              <Sparkles size={13} /> {tr('Ripristina Top Scienza')}
            </button>
          </div>
          <p className="sv3-quiz-note">{tr('Abbiamo già pre-selezionato i migliori esercizi per ogni muscolo secondo Jeff Nippard e la letteratura. Tocca per personalizzarli.')}</p>

          <div className="sp-muscles">
            {splitMuscles.map(muscle => {
              const list = rankedByMuscle[muscle] || [];
              const chosen = effectiveSelection[muscle] || [];
              const { min, max } = muscleExerciseBounds(muscle, form.gender);
              const isValid = chosen.length >= min && chosen.length <= max;
              const atMax = chosen.length >= max;
              const topCue = list.find(e => chosen.includes(e.name) && e.scienceCue)?.scienceCue
                || list.find(e => e.scienceTier === 'S+' || e.scienceTier === 'S')?.scienceCue;
              return (
                <section key={muscle} className={`sp-muscle ${isValid && chosen.length > 0 ? 'is-valid' : ''}`}>
                  <header className="sp-muscle-head">
                    <div>
                      <h4>{tr(muscle)}</h4>
                      <span>{selectedSplit.days.filter(d => d.muscles.includes(muscle)).map(d => d.name).join(' · ')}</span>
                    </div>
                    <span className={`sp-count ${isValid && chosen.length > 0 ? 'is-valid' : chosen.length > 0 ? 'is-partial' : ''}`}>
                      {isValid && chosen.length > 0 && <Check size={11} strokeWidth={3} />}
                      {min === 0 && chosen.length === 0 ? tr('Opzionale · 0–{max}', { max }) : `${chosen.length}/${min}–${max}`}
                    </span>
                  </header>
                  {topCue && <p className="sp-science-cue">{tr(topCue)}</p>}
                  <div className="sp-ex-grid">
                    {list.map(ex => {
                      const isPicked = chosen.includes(ex.name);
                      return (
                        <button
                          key={ex.id || ex.name}
                          type="button"
                          aria-pressed={isPicked}
                          disabled={!isPicked && atMax}
                          title={ex.scienceCue ? tr(ex.scienceCue) : undefined}
                          className={`sp-ex-chip ${isPicked ? 'is-picked' : ''} ${ex.scienceTier === 'S+' ? 'is-splus' : ''}`}
                          onClick={() => toggleSplitExercise(muscle, ex.name)}
                        >
                          {ex.scienceTier && (
                            <span className={`sp-ex-tier tier-${ex.scienceTier.toLowerCase().replace('+', 'plus')}`}>
                              {ex.scienceTier}
                            </span>
                          )}
                          <span className="sp-ex-name">{ex.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        </div>}
      </>}

      {step === lastStep && <div className="sv3-quiz-recap">
        {repeat && <p className="sv3-quiz-note">{tr('Confermando inizierai un nuovo mesociclo. Quello attuale sarà archiviato; storico, annotazioni e XP vengono conservati.')}</p>}
        <p className="sv3-quiz-note">{tr('Partenza:')} {new Date(`${form.startDate}T00:00:00`).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        {specialization && !form.priorities.length && <p className="sv3-quiz-note">{tr('Torna alle priorità e seleziona almeno un distretto attivo.')}</p>}
        <div className="sv3-quiz-recap-stats">
          <span><strong>{tr(LEVELS.find(l => l[0] === form.experience)?.[1])}</strong><small>{tr('Il tuo livello')}</small></span>
          <span><strong>{form.daysPerWeek} × {form.minutesPerSession}′</strong><small>{tr('Alla settimana')}</small></span>
        </div>
        {createSplit && selectedSplit && (
          <p className="sv3-quiz-note">
            <strong>{tr('Split inclusa:')}</strong> {tr(selectedSplit.name)} ({tr('{n} schede sincronizzate con Scienza', { n: selectedSplit.days.length })})
          </p>
        )}
        <ScienceHistoryReview workouts={previousWorkouts} choices={historicalRir} onChange={setHistoricalRir} />
        <h4>{specialization ? tr('Le tue priorità') : tr('La tua base di crescita')}</h4>
        {(specialization ? form.priorities : activeMuscles).map(m => <div className="sv3-quiz-dose" key={m}><span>{tr(m)}</span><strong>{preview.targets[m]}<small> {tr('serie')}</small></strong></div>)}
        {specialization && <p className="sv3-quiz-note">{tr('Base di crescita nelle prime due settimane: {muscles}.', { muscles: activeMuscles.filter(m => !form.priorities.includes(m)).map(m => tr(m)).join(', ') })}</p>}
        {preview.timeWarning && <p className="sv3-quiz-note">{tr(preview.timeWarning)}</p>}
        <p className="sv3-quiz-note">{specialization
          ? tr('I distretti fuori priorità conservano la base. Sui target la progressione prosegue anche con stanchezza lieve; i segnali marcati possono fermare gli aumenti.')
          : isFemale
            ? tr('Partenza calibrata sui volumi femminili (fino a {limit} serie/seduta, entro {n} serie settimanali). Glutei, quadricipiti e femorali sono sempre prioritari.', { limit: sessionLimit, n: Number(form.daysPerWeek) * sessionLimit })
            : tr('Partenza dal MAV basso, entro {n} serie settimanali. Recupero e andamento dei carichi guidano gli aumenti e la distribuzione. Se il budget non basta, riduciamo prima polpacci, addome e femorali, anche sotto MEV se necessario.', { n: Number(form.daysPerWeek) * sessionLimit })}
        </p>
      </div>}
    </>}
    </Sheet>}
  </>;
}
