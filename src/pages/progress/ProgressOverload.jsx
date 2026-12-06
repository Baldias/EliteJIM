import { isMachineExercise, locationKey, gymLabel } from '../../utils/gymLocation';
import ProgressLocationFilter from '../../components/ProgressLocationFilter';
import React, { useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import MuscleWeeklyProgress from './MuscleWeeklyProgress';
import { useStore } from '../../store/useStore';
import { EXERCISE_CATEGORIES, getAllExercises, getExerciseCategories } from '../../data/exercises';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts';
import { ExerciseAutocomplete } from '../../components/ExerciseAutocomplete';
import { getMuscleLevelByXp } from '../../utils/gamification';
import { Zap, Search, Trophy, TrendingUp, TrendingDown, Flame, StickyNote, MessageSquareDashed, ChevronRight } from 'lucide-react';
import { markNoteChanges } from '../../utils/exerciseNotes';
import { getSessionNote } from '../../utils/sessionNote';
import { getExerciseStats, sortExercisesByStreakAndRecency } from '../../utils/exerciseStreaks';
import { estimate1RM, getBodyweightLoad, resolveBodyweight, MAX_RELIABLE_REPS, REFERENCE_BODYWEIGHT_KG } from '../../utils/oneRepMax';
import { EXERCISE_RANGES, rangeStart, resolveDefaultRange, smoothedChange } from '../../utils/progressRange';
import { usePinchSteps } from '../../hooks/usePinchSteps';
import { useChartScrub } from '../../hooks/useChartScrub';
import WorkoutDetailSheet from '../../components/WorkoutDetailSheet';
import './ProgressOverload.css';
import { locale, tr } from '../../i18n';

const EMPTY_ARRAY = [];
const EMPTY_OBJECT = {};

const round1 = (n) => Math.round(n * 10) / 10;
const fmtNum = (n) => round1(n).toLocaleString(locale(), { maximumFractionDigits: 1 });
const fmtSigned = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtNum(Math.abs(n))}`;
const fmtShortDate = (t) => new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }).replace('.', '');
const fmtAxisDate = (t) => new Date(t).toLocaleDateString(locale(), { day: 'numeric', month: 'numeric' });

// One small red square per drop set done in that session
function DropSquares({ count }) {
    return (
        <span className="pg-drop-squares" aria-label={tr('{n} drop', { n: count })}>
            {Array.from({ length: Math.min(count, 5) }, (_, i) => <span key={i} className="pg-drop-square" />)}
        </span>
    );
}

const fmtLongDate = (t) => new Date(t).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).replace('.', '');
const fmtPct = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n).toLocaleString(locale(), { maximumFractionDigits: 1, minimumFractionDigits: Math.abs(n) < 10 ? 1 : 0 })}%`;
const NoTooltip = () => null;

// Selected session, shown in a fixed strip above the chart so it never covers a point.
// Shows drop sets and notes immediately on hover/tap; tapping the strip opens the whole workout.
function SessionStrip({ d, unit, prefix, onOpen }) {
    const hasDetails = Boolean(d.drops?.length > 0 || d.sessionNote || d.note);
    return (
        <button type="button" className="pg-session" onClick={onOpen} aria-label={tr("Apri l'allenamento del {date}", { date: fmtLongDate(d.time) })}>
            <span className="pg-session-top">
                <span className="pg-session-main">
                    <span className="pg-session-date">{fmtLongDate(d.time)}{d.locationLabel ? ` · ${d.locationLabel}` : ''}</span>
                    <span className="pg-session-set">
                        {d.kg > 0 ? `${fmtNum(d.kg)}kg × ${d.reps}` : `${d.reps} reps`}
                        {d.isPR && <span className="pg-session-pr"><Trophy size={11} /> PR</span>}
                    </span>
                </span>
                <span className="pg-session-side">
                    <span className="pg-session-value">{prefix}{fmtNum(d.value)} <small>{unit}</small></span>
                    <span className="pg-session-open">{tr('Apri')} <ChevronRight size={12} /></span>
                </span>
            </span>
            {hasDetails && (
                <span className="pg-session-details">
                    {d.drops?.length > 0 && (
                        <span className="pg-session-detail is-drop">
                            <DropSquares count={d.drops.length} />
                            <span>
                                <strong>{tr('Drop set')}:</strong>{' '}
                                {d.drops.map(drop => (drop.kg > 0 ? `${fmtNum(drop.kg)}kg × ${drop.reps}` : `${drop.reps} reps`)).join(' · ')}
                            </span>
                        </span>
                    )}
                    {d.sessionNote && (
                        <span className="pg-session-detail is-session">
                            <MessageSquareDashed size={12} />
                            <span><strong>{tr('Nota della sessione')}:</strong> {d.sessionNote}</span>
                        </span>
                    )}
                    {d.note && (
                        <span className="pg-session-detail">
                            <StickyNote size={12} />
                            <span><strong>{d.noteChanged ? tr('Nota nuova') : tr('Nota')}:</strong> {d.note}</span>
                        </span>
                    )}
                </span>
            )}
        </button>
    );
}

function ChartDot({ cx, cy, payload, selectedTime }) {
    if (!Number.isFinite(cx) || !Number.isFinite(cy)) return null;
    const dot = payload.isPR
        ? <circle cx={cx} cy={cy} r={5} fill="var(--c-streak)" stroke="var(--c-bg)" strokeWidth={2} />
        : <circle cx={cx} cy={cy} r={3.5} fill="var(--c-bg)" stroke="var(--c-primary)" strokeWidth={2} />;
    // Sessions with drop sets get a small red square above the point,
    // sessions where the exercise note changed a small dot below it
    const drop = payload.drops?.length ? <rect x={cx - 3} y={cy - 14} width={6} height={6} rx={1.5} fill="var(--c-danger)" /> : null;
    const note = payload.noteChanged ? <circle cx={cx} cy={cy + 11} r={2.5} fill="var(--c-text-muted)" /> : null;
    const ring = payload.time === selectedTime ? <circle cx={cx} cy={cy} r={9} fill="none" stroke="var(--c-text)" strokeOpacity={0.7} strokeWidth={1.5} /> : null;
    // data-time lets the finger scrub snap to the dots actually drawn (useChartScrub)
    return <g data-time={payload.time}>{ring}{dot}{drop}{note}</g>;
}

function ProgressOverload() {
    const history = useStore(state => state.history) || EMPTY_ARRAY;
    const customExercises = useStore(state => state.customExercises) || EMPTY_ARRAY;
    const exerciseOverrides = useStore(state => state.exerciseOverrides) || EMPTY_OBJECT;
    const muscleXP = useStore(state => state.muscleXP) || EMPTY_OBJECT;
    const bodyweight = useStore(resolveBodyweight);
    const aliases = useStore(state => state.gymLocationAliases) || EMPTY_OBJECT;
    const [locationChoice, setLocationChoice] = useState(null);
    const [rangeChoice, setRangeChoice] = useState(null);
    const [now] = useState(() => Date.now());
    const [selectedTime, setSelectedTime] = useState(null);
    const [openWorkoutId, setOpenWorkoutId] = useState(null);

    const [searchParams] = useSearchParams();
    const requestedExercise = searchParams.get('exercise') || '';
    const science = useStore(state => state.scienceState);
    const [selectedCategory, setSelectedCategory] = useState(null);
    const [selectedExercise, setSelectedExercise] = useState(requestedExercise);
    const [searchText, setSearchText] = useState(requestedExercise);
    const selectCategory = key => {
        setSelectedCategory(key);
        setSelectedExercise('');
        setSearchText('');
    };

    const allExercisesDB = useMemo(() => getAllExercises(customExercises, exerciseOverrides), [customExercises, exerciseOverrides]);

    // Last use and weekly streak of every exercise with at least one completed set
    const exerciseStats = useMemo(() => getExerciseStats(history), [history]);

    // Exercises on a streak first (longest first), then the most recently used
    const trainedExercises = useMemo(() => {
        const names = new Set(exerciseStats.keys());
        if (requestedExercise) names.add(requestedExercise);
        return sortExercisesByStreakAndRecency(names, exerciseStats);
    }, [exerciseStats, requestedExercise]);

    // Only muscle groups that actually have trained exercises, with their count
    const categories = useMemo(() => {
        return Object.entries(EXERCISE_CATEGORIES)
            .map(([key, label]) => {
                const names = new Set(allExercisesDB.filter(e => getExerciseCategories(e).includes(label)).map(e => e.name));
                return { key, label, count: trainedExercises.filter(n => names.has(n)).length };
            })
            .filter(c => c.count > 0);
    }, [allExercisesDB, trainedExercises]);

    const activeCategory = categories.some(c => c.key === selectedCategory) ? selectedCategory : null;

    const availableExercises = useMemo(() => {
        if (!activeCategory) return trainedExercises;
        const categoryLabel = EXERCISE_CATEGORIES[activeCategory];
        const categoryExNames = new Set(allExercisesDB
            .filter(e => getExerciseCategories(e).includes(categoryLabel))
            .map(e => e.name));
        return trainedExercises.filter(name => categoryExNames.has(name));
    }, [trainedExercises, activeCategory, allExercisesDB]);

    const currentExercise = availableExercises.includes(selectedExercise) ? selectedExercise : '';
    const machine = isMachineExercise(currentExercise, allExercisesDB);
    const locationFilter = machine && locationChoice?.exercise === currentExercise ? locationChoice.value : 'all';

    // Bodyweight moved by pull-ups, dips, push-ups: their 1RM is the added weight
    const bodyweightLoad = useMemo(
        () => getBodyweightLoad(currentExercise, allExercisesDB, bodyweight),
        [currentExercise, allExercisesDB, bodyweight]
    );

    // One point per session: the best working set by estimated 1RM (reps when no weight was ever added)
    const sessions = useMemo(() => {
        if (!currentExercise) return [];
        const list = [];
        history.forEach(workout => {
            const time = Number(workout?.startTime || workout?.endTime);
            if (!Number.isFinite(time)) return;
            if (machine && locationFilter !== 'all' && locationKey(workout) !== locationFilter) return;
            const ex = (workout?.exercises || []).find(e => e?.name === currentExercise);
            if (!ex) return;
            let best = null;
            (ex.sets || []).filter(s => s?.done && !s.isDropset).forEach(s => {
                const kg = parseFloat(s.kg) || 0;
                const reps = parseInt(s.reps, 10) || 0;
                if (reps <= 0) return;
                const rm = estimate1RM(kg, reps, bodyweightLoad);
                const better = !best
                    || (rm || 0) > (best.rm || 0)
                    || (!rm && !best.rm && reps > best.reps);
                if (better) best = { kg, reps, rm };
            });
            // Drop sets never enter the 1RM: they are only shown on the session
            const drops = (ex.sets || []).filter(s => s?.done && s.isDropset && (parseInt(s.reps, 10) || 0) > 0)
                .map(s => ({ kg: parseFloat(s.kg) || 0, reps: parseInt(s.reps, 10) || 0 }));
            if (best) list.push({ workoutId: workout.id, time, location: locationKey(workout), locationLabel: machine ? gymLabel(workout.gymLocation, aliases) : null, ...best, drops, note: ex.notes, sessionNote: getSessionNote(workout) });
        });
        list.sort((a, b) => a.time - b.time);

        const hasLoad = list.some(s => s.kg > 0);
        // Compare each session with the previous one in the visible history: the list is
        // already narrowed to one location when a filter is set, while "Tutte le località"
        // is a single overall history. Keying by location here made the first session at a
        // new gym (or an unlocated one) show "Inizio" even when it was the latest session.
        let last = null;
        return markNoteChanges(list).map(s => {
            const value = hasLoad ? round1(s.rm || 0) : s.reps;
            const isPR = Boolean(last && value > last.max);
            const delta = last ? round1(value - last.value) : null;
            last = { value, max: Math.max(last?.max || 0, value) };
            return { ...s, value, delta, isPR };
        });
    }, [history, currentExercise, bodyweightLoad, machine, locationFilter, aliases]);

    const defaultRange = useMemo(() => resolveDefaultRange(sessions, now), [sessions, now]);
    const range = rangeChoice?.exercise === currentExercise ? rangeChoice.value : defaultRange;
    // Pinch on the chart: zoom in → shorter period (1M), zoom out → longer (1A, Max)
    const chartPinchRef = usePinchSteps(dir => setRangeChoice(prev => {
        const cur = prev?.exercise === currentExercise ? prev.value : defaultRange;
        const i = EXERCISE_RANGES.findIndex(r => r.id === cur);
        const next = EXERCISE_RANGES[Math.max(0, Math.min(EXERCISE_RANGES.length - 1, i + dir))];
        if (next.id !== cur) navigator.vibrate?.(8);
        return { exercise: currentExercise, value: next.id };
    }));
    // One finger sliding sideways on the chart moves the selected session, snapping to each dot
    const chartScrubRef = useChartScrub(time => {
        setSelectedTime(time);
        navigator.vibrate?.(4);
    });
    const chartRef = useCallback(node => {
        chartPinchRef(node);
        chartScrubRef(node);
    }, [chartPinchRef, chartScrubRef]);

    const hasLoad = sessions.some(s => s.kg > 0);
    const unit = hasLoad ? 'kg' : 'reps';

    const summary = useMemo(() => {
        if (sessions.length === 0) return null;
        const last = sessions[sessions.length - 1];
        const best = Math.max(...sessions.map(s => s.value));
        let streak = 0;
        for (let i = sessions.length - 1; i >= 1 && sessions[i].delta > 0; i--) streak++;
        const step = last.kg > 0 && last.kg < 20 ? 1 : 2.5;
        const nextTarget = last.kg > 0 ? `${fmtNum(last.kg)}kg × ${last.reps + 1}` : `${last.reps + 1} reps`;
        const altTarget = last.kg > 0 ? `${fmtNum(last.kg + step)}kg × ${last.reps}` : null;
        return { last, best, streak, nextTarget, altTarget };
    }, [sessions]);

    const log = useMemo(() => sessions.slice(-6).reverse(), [sessions]);

    // Sessions inside the chosen time window (deltas and PRs still compare with the whole history)
    const visibleSessions = useMemo(() => {
        const from = rangeStart(range, now);
        return sessions.filter(s => s.time >= from);
    }, [sessions, range, now]);

    // Change of the 1RM over the window: mean of the first 3 sessions vs mean of the last 3.
    // Bodyweight exercises compare the whole moved mass, not just the added weight.
    const change = useMemo(() => {
        const offset = hasLoad ? bodyweightLoad : 0;
        return smoothedChange(visibleSessions.map(s => s.value + offset));
    }, [visibleSessions, hasLoad, bodyweightLoad]);

    const selected = visibleSessions.find(s => s.time === selectedTime) || visibleSessions[visibleSessions.length - 1] || null;
    const openWorkout = openWorkoutId != null ? history.find(w => w.id === openWorkoutId) : null;
    const rangeInfo = EXERCISE_RANGES.find(r => r.id === range) || EXERCISE_RANGES[EXERCISE_RANGES.length - 1];

    // Hover or drag on the chart previews the nearest session in the strip above
    const pickSession = useCallback((state) => {
        const raw = state?.activeTooltipIndex ?? state?.activeIndex;
        const index = raw == null || raw === '' ? NaN : Number(raw);
        if (!Number.isInteger(index)) return;
        const session = visibleSessions[index];
        if (session) setSelectedTime(prev => (prev === session.time ? prev : session.time));
    }, [visibleSessions]);

    // Tapping the chart only selects the session in the strip above:
    // the workout opens from the strip ("Apri"), never from the chart itself.
    const selectTappedSession = useCallback((state) => {
        const raw = state?.activeTooltipIndex ?? state?.activeIndex;
        const index = raw == null || raw === '' ? NaN : Number(raw);
        const session = Number.isInteger(index) ? visibleSessions[index] : null;
        if (session) setSelectedTime(session.time);
    }, [visibleSessions]);

    return (
        <div className="ej-page pg-page">
            <div className="ej-glow" aria-hidden="true" />

            <header>
                <h1 className="ej-title">{tr('Progressi')}</h1>
                <p className="ej-eyebrow">{tr('Volume settimanale & sovraccarico progressivo')}</p>
            </header>

            {/* Muscle group filter: one scrollable row, only trained groups */}
            {categories.length > 0 && (
                <div className="pg-filter" role="tablist" aria-label={tr('Filtra per gruppo muscolare')}>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={!activeCategory}
                        className={`pg-filter-chip ${!activeCategory ? 'is-active' : ''}`}
                        onClick={() => selectCategory(null)}
                    >
                        {tr('Tutti')} <span className="pg-filter-count">{trainedExercises.length}</span>
                    </button>
                    {categories.map(({ key, label, count }) => (
                        <button
                            type="button"
                            role="tab"
                            key={key}
                            aria-selected={activeCategory === key}
                            className={`pg-filter-chip ${activeCategory === key ? 'is-active' : ''}`}
                            onClick={() => selectCategory(key)}
                        >
                            {tr(label)} <span className="pg-filter-count">{count}</span>
                        </button>
                    ))}
                </div>
            )}

            {availableExercises.length === 0 ? (
                <div className="ej-card pg-empty">
                    {activeCategory
                        ? tr('Nessun esercizio completato per {group}.', { group: tr(EXERCISE_CATEGORIES[activeCategory]) })
                        : tr('Nessun dato disponibile. Inizia ad allenarti per vedere i tuoi progressi!')}
                </div>
            ) : (
                <>
                    {/* Search only in "Tutti"; a muscle group lists its exercises directly */}
                    {activeCategory ? (
                        <div className="pg-exercises" role="list" aria-label={tr('Esercizi')}>
                            {availableExercises.map(name => (
                                <button
                                    type="button"
                                    role="listitem"
                                    key={name}
                                    aria-pressed={currentExercise === name}
                                    className={`pg-exercise-chip ${currentExercise === name ? 'is-active' : ''}`}
                                    onClick={() => setSelectedExercise(currentExercise === name ? '' : name)}
                                >
                                    {name}
                                    {exerciseStats.get(name)?.streak > 0 && (
                                        <span className="pg-exercise-streak" title={tr('Streak: {n} settimane di fila', { n: exerciseStats.get(name).streak })}>
                                            <Flame size={12} fill="currentColor" />{exerciseStats.get(name).streak}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="pg-search">
                            <Search size={18} className="pg-search-icon" />
                            <ExerciseAutocomplete
                                value={searchText}
                                onChange={val => { setSearchText(val); setSelectedExercise(''); }}
                                onSelect={setSelectedExercise}
                                options={availableExercises}
                                placeholder={tr('Cerca esercizio...')}
                            />
                        </div>
                    )}

                    {activeCategory && currentExercise && <button type="button" className="pg-overview-btn" onClick={() => setSelectedExercise('')}>{tr('Torna alle serie settimanali')}</button>}
                    {activeCategory && !currentExercise && <MuscleWeeklyProgress muscle={EXERCISE_CATEGORIES[activeCategory]} history={history} db={allExercisesDB} science={science} />}
                    {currentExercise && machine && <ProgressLocationFilter history={history} exercise={currentExercise} value={locationFilter} onChange={value => setLocationChoice({ exercise: currentExercise, value })} />}
                    {currentExercise && !summary && <div className="ej-card pg-empty">{tr('Nessuna sessione completata per {exercise}. I progressi appariranno dopo aver salvato l’allenamento.', { exercise: currentExercise })}</div>}
                    {!activeCategory && !currentExercise && <p className="pg-hero-note">{tr('Scegli un distretto per vedere le serie settimanali oppure cerca un esercizio.')}</p>}
                    {summary && (
                        <>
                            {/* 1RM hero + chart */}
                            <section className="ej-card pg-hero">
                                <div className="pg-hero-head">
                                    <div>
                                        <p className="pg-kicker">
                                            {hasLoad ? (bodyweightLoad > 0 ? tr('1RM stimato · zavorra') : '1RM stimato') : tr('Ripetizioni massime')}
                                        </p>
                                        <p className="pg-hero-value">
                                            {hasLoad && bodyweightLoad > 0 ? '+' : ''}{fmtNum(summary.last.value)} <span>{unit}</span>
                                            {change && (
                                                <em className={`pg-change ${change.pct >= 0.05 ? 'is-up' : change.pct <= -0.05 ? 'is-down' : ''}`} title={tr('Variazione nel periodo')}>
                                                    {fmtPct(change.pct)}
                                                </em>
                                            )}
                                        </p>
                                        {change && (
                                            <p className="pg-change-note">
                                                {change.k === 1
                                                    ? tr('{period} · prima vs ultima sessione', { period: tr(rangeInfo.period) })
                                                    : tr('{period} · media prime {k} vs ultime {k} sessioni', { period: tr(rangeInfo.period), k: change.k })}
                                            </p>
                                        )}
                                    </div>
                                    <div className="pg-hero-badges">
                                        {summary.last.isPR && (
                                            <span className="pg-pr-badge"><Trophy size={14} /> {tr('Nuovo PR')}</span>
                                        )}
                                        {exerciseStats.get(currentExercise)?.streak > 0 && (
                                            <span className="pg-streak-badge" title={tr('Streak: {n} settimane di fila', { n: exerciseStats.get(currentExercise).streak })}>
                                                <Flame size={14} fill="currentColor" /> {exerciseStats.get(currentExercise).streak} {tr('sett')}
                                            </span>
                                        )}
                                    </div>
                                </div>

                                <div className="pg-range" role="group" aria-label={tr('Intervallo di tempo')}>
                                    {EXERCISE_RANGES.map(r => (
                                        <button
                                            type="button"
                                            key={r.id}
                                            aria-pressed={range === r.id}
                                            className={range === r.id ? 'is-active' : ''}
                                            onClick={() => setRangeChoice({ exercise: currentExercise, value: r.id })}
                                        >
                                            {tr(r.label)}
                                        </button>
                                    ))}
                                </div>

                                {selected ? (
                                    <SessionStrip
                                        d={selected}
                                        unit={unit}
                                        prefix={hasLoad && bodyweightLoad > 0 ? '+' : ''}
                                        onOpen={() => setOpenWorkoutId(selected.workoutId)}
                                    />
                                ) : (
                                    <p className="pg-range-empty">{tr('Nessuna sessione in questo periodo.')}</p>
                                )}

                                {visibleSessions.length > 0 && (
                                    <div className="pg-chart pg-chart--scrub" ref={chartRef}>
                                        <ResponsiveContainer width="100%" height="100%">
                                            <AreaChart
                                                data={visibleSessions}
                                                margin={{ top: 16, right: 8, left: -22, bottom: 0 }}
                                                onMouseMove={pickSession}
                                                onClick={selectTappedSession}
                                            >
                                                <defs>
                                                    <linearGradient id="pgArea" x1="0" y1="0" x2="0" y2="1">
                                                        <stop offset="0%" stopColor="var(--c-primary)" stopOpacity={0.3} />
                                                        <stop offset="100%" stopColor="var(--c-primary)" stopOpacity={0} />
                                                    </linearGradient>
                                                </defs>
                                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                                                <XAxis
                                                    dataKey="time"
                                                    type="number"
                                                    scale="time"
                                                    domain={['dataMin', 'dataMax']}
                                                    padding={{ left: 8, right: 8 }}
                                                    tickFormatter={fmtAxisDate}
                                                    stroke="var(--c-text-dim)"
                                                    fontSize={10}
                                                    tickMargin={10}
                                                    axisLine={false}
                                                    tickLine={false}
                                                    minTickGap={16}
                                                />
                                                <YAxis
                                                    stroke="var(--c-text-dim)"
                                                    fontSize={10}
                                                    axisLine={false}
                                                    tickLine={false}
                                                    domain={[(min) => Math.floor(min - 2), (max) => Math.ceil(max + 2)]}
                                                    allowDecimals={false}
                                                />
                                                {/* No floating tooltip: the details live in the strip above, never on top of a point */}
                                                <Tooltip content={NoTooltip} cursor={false} />
                                                {/* Guide line on the selected session: follows the finger while scrubbing */}
                                                {selected && <ReferenceLine x={selected.time} stroke="var(--c-text)" strokeOpacity={0.25} strokeWidth={1} />}
                                                <Area
                                                    type="monotone"
                                                    dataKey="value"
                                                    stroke="var(--c-primary)"
                                                    strokeWidth={3}
                                                    fill="url(#pgArea)"
                                                    dot={<ChartDot selectedTime={selected?.time} />}
                                                    activeDot={{ r: 6, strokeWidth: 0, fill: 'var(--c-primary)' }}
                                                    animationDuration={900}
                                                />
                                            </AreaChart>
                                        </ResponsiveContainer>
                                    </div>
                                )}

                                <div className="pg-legend">
                                    <span><i style={{ background: 'var(--c-primary)' }} /> {hasLoad ? tr('1RM stimato') : 'Reps'}</span>
                                    <span><i style={{ background: 'var(--c-streak)' }} /> {tr('Nuovo PR')}</span>
                                </div>

                                {hasLoad && summary.last.reps > MAX_RELIABLE_REPS && (
                                    <p className="pg-hero-note">
                                        {tr('Stima meno precisa: sopra le {n} ripetizioni l\'1RM stimato può scostarsi del 5-10%. Per un dato affidabile usa serie da 3-10 reps.', { n: MAX_RELIABLE_REPS })}
                                    </p>
                                )}
                                {hasLoad && bodyweightLoad > 0 && !bodyweight && (
                                    <p className="pg-hero-note">
                                        {tr('Calcolato con un peso corporeo di {kg} kg: impostalo in Impostazioni per una stima esatta.', { kg: REFERENCE_BODYWEIGHT_KG })}
                                    </p>
                                )}
                            </section>

                            {/* Insights */}
                            <div className="pg-insights">
                                <div className="ej-card pg-insight">
                                    <span className="pg-insight-label">Personal Best</span>
                                    <span className="pg-insight-value is-primary">{hasLoad && bodyweightLoad > 0 ? '+' : ''}{fmtNum(summary.best)}{unit === 'kg' ? 'kg' : ''}</span>
                                    <span className="pg-insight-sub">{hasLoad ? tr('1RM stimato') : 'reps'}</span>
                                </div>
                                <div className="ej-card pg-insight">
                                    <span className="pg-insight-label">{tr('Ultima Sessione')}</span>
                                    <span className="pg-insight-value">
                                        {summary.last.kg > 0 ? `${fmtNum(summary.last.kg)}kg × ${summary.last.reps}` : `${summary.last.reps} reps`}
                                    </span>
                                    <span className="pg-insight-sub">{fmtShortDate(summary.last.time)}</span>
                                </div>
                                <div className="ej-card pg-insight">
                                    <span className="pg-insight-label">Overload</span>
                                    <span className={`pg-insight-value ${summary.last.delta > 0 ? 'is-up' : summary.last.delta < 0 ? 'is-down' : ''}`}>
                                        {summary.last.delta == null ? '—' : `${fmtSigned(summary.last.delta)}${unit === 'kg' ? 'kg' : ''}`}
                                    </span>
                                    <span className="pg-insight-sub">{tr('vs sessione prec.')}</span>
                                </div>
                            </div>

                            {/* Overload status */}
                            {sessions.length >= 2 && (
                                summary.streak > 0 ? (
                                    <div className="pg-status is-up">
                                        <span className="pg-status-icon"><TrendingUp size={20} /></span>
                                        <div>
                                            <p className="pg-status-title">
                                                {summary.streak === 1 ? tr('Overload nell\'ultima sessione') : tr('{n} sessioni di fila in overload', { n: summary.streak })}
                                            </p>
                                            <p className="pg-status-sub">{tr('Prossimo obiettivo:')} {summary.nextTarget}{summary.altTarget ? ` ${tr('o')} ${summary.altTarget}` : ''}</p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="pg-status is-flat">
                                        <span className="pg-status-icon"><TrendingDown size={20} /></span>
                                        <div>
                                            <p className="pg-status-title">{tr("Nessun overload nell'ultima sessione")}</p>
                                            <p className="pg-status-sub">{tr('Per sbloccarlo punta a')} {summary.nextTarget}{summary.altTarget ? ` ${tr('o')} ${summary.altTarget}` : ''}</p>
                                        </div>
                                    </div>
                                )
                            )}

                            {/* Session log */}
                            <h2 className="ej-section-title">{tr('Storico sovraccarico')}</h2>
                            <div className="ej-card pg-log">
                                {log.map((s, idx) => (
                                    <div key={`${s.workoutId ?? s.time}-${idx}`} className="pg-log-row">
                                        <span className="pg-log-date">{fmtShortDate(s.time)}</span>
                                        <div className="pg-log-main">
                                            <span className="pg-log-set">{s.kg > 0 ? `${fmtNum(s.kg)}kg × ${s.reps}` : `${s.reps} reps`}</span>
                                            <span className="pg-log-cap">{tr('Miglior serie')}{s.drops?.length > 0 && <> · <DropSquares count={s.drops.length} /> {tr('{n} drop', { n: s.drops.length })}</>}</span>
                                        </div>
                                        <div className="pg-log-rm">
                                            <span className="pg-log-set">
                                                {s.isPR && <Trophy size={12} className="pg-log-trophy" />}
                                                {fmtNum(s.value)} {unit}
                                            </span>
                                            <span className="pg-log-cap">{hasLoad ? '1RM' : 'Reps'}</span>
                                        </div>
                                        <span className={`ej-pill ${s.delta == null ? 'ej-pill--flat' : s.delta > 0 ? 'ej-pill--up' : s.delta < 0 ? 'ej-pill--down' : 'ej-pill--flat'}`}>
                                            {s.delta == null ? tr('Inizio') : fmtSigned(s.delta)}
                                        </span>
                                        {s.sessionNote && (
                                            <p className="pg-log-note is-session"><MessageSquareDashed size={12} /> <span>{s.sessionNote}</span></p>
                                        )}
                                        {s.noteChanged && (
                                            <p className="pg-log-note"><StickyNote size={12} /> <span>{s.note}</span></p>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </>
                    )}
                    {/* RPG level of the selected muscle group */}
                    {activeCategory && (() => {
                        const label = EXERCISE_CATEGORIES[activeCategory];
                        const xp = muscleXP[label] || 0;
                        const levelData = getMuscleLevelByXp(xp);
                        return (
                            <div className="ej-card pg-rpg">
                                <h3 className="pg-rpg-title"><Zap size={18} /> {tr('Livelli RPG')}</h3>
                                <div className="pg-rpg-level">
                                    <div className="pg-rpg-row">
                                        <span className="pg-rpg-name">{tr(label)}</span>
                                        <span className="pg-rpg-meta">
                                            <span>{xp.toLocaleString(locale())} XP</span>
                                            <strong>Lv. {levelData.level}</strong>
                                        </span>
                                    </div>
                                    <div className="ej-track"><span style={{ width: `${levelData.progressPercent}%` }} /></div>
                                </div>
                            </div>
                        );
                    })()}


                </>
            )}
            {openWorkout && (
                <WorkoutDetailSheet workout={openWorkout} focusExercise={currentExercise} onClose={() => setOpenWorkoutId(null)} />
            )}
        </div>
    );
}

export default ProgressOverload;
