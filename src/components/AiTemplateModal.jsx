import React, { useState, useMemo, useEffect } from 'react';
import { useStore } from '../store/useStore';
import { getAllExercises, EXERCISE_CATEGORIES, EQUIPMENT_TYPES } from '../data/exercises';
import { 
  buildAiWorkoutPrompt, 
  exerciseStreaksForPrompt,
  scienceWeekForPrompt,
  parseAndValidateWorkoutJson,
  formatTemplatesForExport,
  downloadTemplatesAsJson
} from '../utils/aiRoutineHelper';
import { planNoteImport } from '../utils/exerciseNotes';
import { 
  Sparkles, Copy, Check, X, Code2, AlertTriangle, Dumbbell, 
  ClipboardPaste, ArrowRight, ChevronDown, ChevronUp, Share2, Download 
} from 'lucide-react';
import './AiTemplateModal.css';
import { tr } from '../i18n';

export function AiTemplateModal({ isOpen, onClose, initialTab = 'prompt' }) {
  const customExercises = useStore(state => state.customExercises || []);
  const exerciseOverrides = useStore(state => state.exerciseOverrides || {});
  const importTemplates = useStore(state => state.importTemplates);
  const addCustomExercises = useStore(state => state.addCustomExercises);
  const templates = useStore(state => state.templates || []);
  const history = useStore(state => state.history);
  const scienceState = useStore(state => state.scienceState);
  const scienceReport = useStore(state => state.scienceReport);
  const showScience = useStore(state => state.showScience);
  const exerciseNotes = useStore(state => state.exerciseNotes);

  const allExercises = useMemo(() => {
    return getAllExercises(customExercises, exerciseOverrides);
  }, [customExercises, exerciseOverrides]);

  const [activeTab, setActiveTab] = useState(initialTab); // 'prompt' | 'import' | 'export'

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  // Form state per prompt
  const [splitDays, setSplitDays] = useState(3);
  const [customGoal, setCustomGoal] = useState('Ipertrofia');
  const [userNotes, setUserNotes] = useState('');
  const [copied, setCopied] = useState(false);
  const [showRawPrompt, setShowRawPrompt] = useState(false);
  const [followScience, setFollowScience] = useState(false);
  const [preferStreaks, setPreferStreaks] = useState(true);

  // Form state per import JSON
  const [jsonInput, setJsonInput] = useState('');
  const [importStatus, setImportStatus] = useState(null);
  // Exercises not in the DB, waiting for the user's ok before the import
  const [pendingNewExercises, setPendingNewExercises] = useState(null);
  // Imported notes that differ from the saved ones: the user picks which to replace
  const [pendingNoteConflicts, setPendingNoteConflicts] = useState(null);

  // Form state per export
  const [selectedTemplateIds, setSelectedTemplateIds] = useState([]);
  const [exportCopied, setExportCopied] = useState(false);

  // Inizializza i template selezionati con tutti i template disponibili
  useEffect(() => {
    if (templates.length > 0) {
      setSelectedTemplateIds(templates.map(t => t.id));
    }
  }, [templates]);

  const scienceWeek = useMemo(
    () => scienceWeekForPrompt({ scienceState, scienceReport, showScience }),
    [scienceState, scienceReport, showScience]
  );
  const useScienceWeek = followScience && Boolean(scienceWeek);
  const streaks = useMemo(
    () => (isOpen ? exerciseStreaksForPrompt(history, allExercises) : []),
    [isOpen, history, allExercises]
  );

  // Genera il prompt in tempo reale
  const generatedPrompt = useMemo(() => {
    return buildAiWorkoutPrompt({
      allExercises,
      splitDays,
      customGoal,
      userNotes: userNotes.trim(),
      streaks: preferStreaks ? streaks : [],
      scienceWeek: useScienceWeek ? scienceWeek : null
    });
  }, [allExercises, splitDays, customGoal, userNotes, streaks, preferStreaks, useScienceWeek, scienceWeek]);

  // Validazione in tempo reale del JSON
  const validationResult = useMemo(() => {
    if (!jsonInput.trim()) return null;
    return parseAndValidateWorkoutJson(jsonInput, allExercises);
  }, [jsonInput, allExercises]);

  // Template filtrati per l'esportazione
  const exportTemplatesList = useMemo(() => {
    return templates.filter(t => selectedTemplateIds.includes(t.id));
  }, [templates, selectedTemplateIds]);

  if (!isOpen) return null;

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(generatedPrompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch (err) {
      const el = document.createElement('textarea');
      el.value = generatedPrompt;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setJsonInput(text);
        setPendingNewExercises(null);
        setPendingNoteConflicts(null);
      }
    } catch (err) {
      alert(tr("Incolla manualmente premendo a lungo nell'area di testo."));
    }
  };

  const handleConfirmImport = () => {
    if (!validationResult || !validationResult.success) return;
    const newExercises = validationResult.stats.newExercises || [];
    if (newExercises.length > 0) {
      setPendingNewExercises(newExercises.map(ex => ({ ...ex, selected: Boolean(ex.category) })));
      return;
    }
    finishImport(0);
  };

  const updatePendingExercise = (idx, changes) => {
    setPendingNewExercises(prev => prev.map((ex, i) => {
      if (i !== idx) return ex;
      const next = { ...ex, ...changes };
      if (changes.category) {
        next.secondaryCategories = (ex.secondaryCategories || []).filter(c => c !== changes.category);
        next.selected = true;
      }
      return next;
    }));
  };

  const toggleSecondary = (idx, cat) => {
    setPendingNewExercises(prev => prev.map((ex, i) => {
      if (i !== idx) return ex;
      const current = ex.secondaryCategories || [];
      return { ...ex, secondaryCategories: current.includes(cat) ? current.filter(c => c !== cat) : [...current, cat] };
    }));
  };

  const handleImportWithNewExercises = (addToDb) => {
    const toAdd = addToDb ? pendingNewExercises.filter(ex => ex.selected && ex.category) : [];
    const added = toAdd.length ? addCustomExercises(toAdd) : 0;
    setPendingNewExercises(null);
    finishImport(added);
  };

  const finishImport = (addedExercises) => {
    const { conflicts } = planNoteImport(validationResult.templates, exerciseNotes);
    if (conflicts.length > 0) {
      setPendingNoteConflicts({ addedExercises, items: conflicts.map(c => ({ ...c, replace: false })) });
      return;
    }
    completeImport(addedExercises, []);
  };

  const toggleNoteReplace = (idx) => {
    setPendingNoteConflicts(prev => ({ ...prev, items: prev.items.map((c, i) => i === idx ? { ...c, replace: !c.replace } : c) }));
  };

  const handleImportWithNotes = () => {
    const { addedExercises, items } = pendingNoteConflicts;
    setPendingNoteConflicts(null);
    completeImport(addedExercises, items.filter(c => c.replace).map(c => c.key));
  };

  const completeImport = (addedExercises, replaceNoteKeys) => {
    const count = importTemplates(validationResult.templates, { replaceNoteKeys });
    const base = count === 1 ? tr('1 scheda importata con successo!') : tr('{n} schede importate!', { n: count });
    setImportStatus({
      success: true,
      count,
      message: addedExercises > 0
        ? `${base} ${addedExercises === 1 ? tr('1 esercizio aggiunto al database.') : tr('{n} esercizi aggiunti al database.', { n: addedExercises })}`
        : base
    });

    setTimeout(() => {
      setImportStatus(null);
      setJsonInput('');
      onClose();
    }, 1400);
  };

  // Funzioni di esportazione
  const handleToggleTemplateSelect = (id) => {
    setSelectedTemplateIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllTemplates = () => {
    if (selectedTemplateIds.length === templates.length) {
      setSelectedTemplateIds([]);
    } else {
      setSelectedTemplateIds(templates.map(t => t.id));
    }
  };

  const handleCopyExportJson = async () => {
    if (exportTemplatesList.length === 0) return;
    const jsonStr = formatTemplatesForExport(exportTemplatesList, exerciseNotes);
    try {
      await navigator.clipboard.writeText(jsonStr);
      setExportCopied(true);
      setTimeout(() => setExportCopied(false), 2500);
    } catch (err) {
      const el = document.createElement('textarea');
      el.value = jsonStr;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      setExportCopied(true);
      setTimeout(() => setExportCopied(false), 2500);
    }
  };

  const handleNativeShareExport = async () => {
    if (exportTemplatesList.length === 0) return;
    const jsonStr = formatTemplatesForExport(exportTemplatesList, exerciseNotes);
    const title = exportTemplatesList.length === 1 
      ? `EliteJIM: ${exportTemplatesList[0].name}`
      : `EliteJIM: ${exportTemplatesList.length} Schede`;

    if (navigator.share) {
      try {
        await navigator.share({ title, text: jsonStr });
      } catch (err) {
        if (err.name !== 'AbortError') {
          handleCopyExportJson();
        }
      }
    } else {
      handleCopyExportJson();
    }
  };

  const handleDownloadExportJson = () => {
    if (exportTemplatesList.length === 0) return;
    const filename = exportTemplatesList.length === 1 
      ? exportTemplatesList[0].name 
      : 'schede-elitejim';
    downloadTemplatesAsJson(exportTemplatesList, filename, exerciseNotes);
  };

  return (
    <div className="ai-modal-overlay" onClick={onClose}>
      <div className="ai-modal-container" onClick={e => e.stopPropagation()}>
        
        {/* Header minimal */}
        <div className="ai-modal-header">
          <div className="ai-modal-title-group">
            <Sparkles size={18} className="ai-modal-sparkle-icon" />
            <div>
              <h2 className="ai-modal-title">{tr('Schede AI & Condivisione')}</h2>
              <p className="ai-modal-subtitle">{tr('Genera con AI, importa o invia schede agli amici')}</p>
            </div>
          </div>
          <button className="ai-modal-close-btn" onClick={onClose} aria-label={tr('Chiudi')}>
            <X size={18} />
          </button>
        </div>

        {/* Segmented Control 3 Tabs */}
        <div className="ai-segmented-tabs-wrapper">
          <div className="ai-segmented-tabs">
            <button
              type="button"
              className={`ai-segment-btn ${activeTab === 'prompt' ? 'active' : ''}`}
              onClick={() => setActiveTab('prompt')}
            >
              <Sparkles size={13} />
              <span>{tr('Prompt AI')}</span>
            </button>
            <button
              type="button"
              className={`ai-segment-btn ${activeTab === 'import' ? 'active' : ''}`}
              onClick={() => setActiveTab('import')}
            >
              <Code2 size={13} />
              <span>{tr('Importa')}</span>
              {validationResult?.success && (
                <span className="ai-segment-badge">{validationResult.templates.length}</span>
              )}
            </button>
            <button
              type="button"
              className={`ai-segment-btn ${activeTab === 'export' ? 'active' : ''}`}
              onClick={() => setActiveTab('export')}
            >
              <Share2 size={13} />
              <span>{tr('Esporta')}</span>
              {templates.length > 0 && (
                <span className="ai-segment-count">({templates.length})</span>
              )}
            </button>
          </div>
        </div>

        {/* Content Area */}
        <div className="ai-modal-body">
          {activeTab === 'prompt' ? (
            <div className="ai-tab-pane">
              
              {/* Opzioni minimali */}
              <div className="ai-options-grid">
                
                {/* Serie della settimana Scienza */}
                {scienceWeek && (
                  <label className={`ai-science-toggle ${useScienceWeek ? 'selected' : ''}`}>
                    <input
                      type="checkbox"
                      className="ai-export-checkbox"
                      checked={followScience}
                      onChange={e => setFollowScience(e.target.checked)}
                    />
                    <span>
                      <strong>{tr('Segui le serie della Scienza')}</strong>
                      <small>{tr('La scheda avrà esattamente le serie per muscolo della settimana {week}, su {n} giorni. Come nella Scienza, conta solo le serie in cui il muscolo è quello principale.', { week: scienceWeek.week, n: scienceWeek.sessions })}</small>
                    </span>
                  </label>
                )}

                {/* Priorità agli esercizi in streak */}
                {streaks.length > 0 && (
                  <label className={`ai-science-toggle ${preferStreaks ? 'selected' : ''}`}>
                    <input
                      type="checkbox"
                      className="ai-export-checkbox"
                      checked={preferStreaks}
                      onChange={e => setPreferStreaks(e.target.checked)}
                    />
                    <span>
                      <strong>{tr('Dai priorità agli esercizi in streak')}</strong>
                      <small>{streaks.length === 1
                        ? tr("L'AI tiene l'esercizio che fai da almeno 2 settimane di fila, così continui a progredire. Lo cambia solo se c'è un motivo.")
                        : tr("L'AI tiene i {n} esercizi che fai da almeno 2 settimane di fila, così continui a progredire. Li cambia solo se c'è un motivo.", { n: streaks.length })}</small>
                    </span>
                  </label>
                )}

                {/* Frequenza */}
                {!useScienceWeek && (
                <div className="ai-option-item">
                  <span className="ai-option-label">{tr('Frequenza settimanale')}</span>
                  <div className="ai-capsule-row">
                    {[2, 3, 4, 5, 6].map(days => (
                      <button
                        key={days}
                        type="button"
                        className={`ai-capsule-btn ${splitDays === days ? 'active' : ''}`}
                        onClick={() => setSplitDays(days)}
                      >
                        {days} gg
                      </button>
                    ))}
                  </div>
                </div>
                )}

                {/* Obiettivo */}
                <div className="ai-option-item">
                  <span className="ai-option-label">{tr('Obiettivo principale')}</span>
                  <div className="ai-capsule-row">
                    {['Ipertrofia', 'Forza', 'Definizione', 'Full Body'].map(goal => (
                      <button
                        key={goal}
                        type="button"
                        className={`ai-capsule-btn ${customGoal === goal ? 'active' : ''}`}
                        onClick={() => setCustomGoal(goal)}
                      >
                        {tr(goal)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Note opzionali */}
                <div className="ai-option-item">
                  <span className="ai-option-label">{tr('Note & personalizzazioni (opzionale)')}</span>
                  <input
                    type="text"
                    className="ai-minimal-input"
                    placeholder={tr('Es. Focus spalle, no stacco per schiena...')}
                    value={userNotes}
                    onChange={e => setUserNotes(e.target.value)}
                  />
                </div>

              </div>

              {/* Prompt Ready Card */}
              <div className="ai-prompt-card">
                <div className="ai-prompt-card-header">
                  <div className="ai-prompt-card-info">
                    <span className="ai-card-title">{tr('Prompt Master pronto')}</span>
                    <span className="ai-card-meta">• {tr('{n} esercizi DB inclusi', { n: allExercises.length })}</span>
                  </div>
                  <button
                    type="button"
                    className="ai-toggle-preview-btn"
                    onClick={() => setShowRawPrompt(!showRawPrompt)}
                  >
                    <span>{showRawPrompt ? tr('Nascondi') : tr('Vedi testo')}</span>
                    {showRawPrompt ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  </button>
                </div>

                {showRawPrompt && (
                  <div className="ai-raw-preview-wrapper">
                    <pre className="ai-raw-prompt-box">
                      {generatedPrompt}
                    </pre>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="ai-footer-actions">
                <button
                  type="button"
                  className={`ai-cta-primary ${copied ? 'copied' : ''}`}
                  onClick={handleCopyPrompt}
                >
                  {copied ? <Check size={17} /> : <Copy size={17} />}
                  <span>{copied ? tr('Prompt Copiato negli Appunti!') : tr('Copia Prompt per ChatGPT / Claude')}</span>
                </button>

                <button
                  type="button"
                  className="ai-subtle-nav-btn"
                  onClick={() => setActiveTab('import')}
                >
                  <span>{tr("Hai già la risposta dell'AI? Incolla il JSON")}</span>
                  <ArrowRight size={14} />
                </button>
              </div>

              {/* Mini Guida in basso */}
              <div className="ai-friend-guide-box">
                <p className="ai-friend-guide-title">{tr('Come funziona?')}</p>
                <p className="ai-friend-guide-text">
                  {tr('1. Clicca')} <strong>{tr('Copia Prompt')}</strong> {tr('qui sopra.')}<br />
                  {tr('2. Incollalo su')} <strong>ChatGPT, Claude {tr('o')} Gemini</strong>.<br />
                  {tr('3. Copia il JSON restituito dall\'AI e incollalo nella scheda')} <strong>{tr('Importa')}</strong>.
                </p>
              </div>

            </div>
          ) : activeTab === 'import' ? (
            <div className="ai-tab-pane">
              
              {/* Textarea Section */}
              <div className="ai-import-pane">
                <div className="ai-import-pane-header">
                  <span className="ai-option-label">{tr("Risposta JSON dall'AI")}</span>
                  <button
                    type="button"
                    className="ai-btn-paste-quick"
                    onClick={handlePasteFromClipboard}
                  >
                    <ClipboardPaste size={13} />
                    <span>{tr('Incolla')}</span>
                  </button>
                </div>

                <textarea
                  className="ai-minimal-textarea"
                  placeholder={tr('Incolla qui il JSON generato da ChatGPT o inviato da un amico (es. [ { "name": "Push A", "exercises": [...] } ])')}
                  value={jsonInput}
                  onChange={e => { setJsonInput(e.target.value); setPendingNewExercises(null); setPendingNoteConflicts(null); }}
                  rows={7}
                  spellCheck={false}
                />
              </div>


              {/* Note diverse da quelle salvate */}
              {pendingNoteConflicts && (
                <div className="ai-new-ex-panel">
                  <p className="ai-new-ex-title">{tr('Vuoi sostituire le tue note?')}</p>
                  <p className="ai-new-ex-text">
                    {tr('Questi esercizi hanno già una tua nota, diversa da quella nel JSON. Se non scegli niente, restano le tue.')}
                  </p>
                  <div className="ai-new-ex-list">
                    {pendingNoteConflicts.items.map((c, idx) => (
                      <div key={c.key} className={`ai-new-ex-card ${c.replace ? 'selected' : ''}`}>
                        <label className="ai-new-ex-head">
                          <input type="checkbox" checked={c.replace} onChange={() => toggleNoteReplace(idx)} />
                          <span className="ai-new-ex-name">{c.name}</span>
                        </label>
                        <p className="ai-new-ex-muscles"><span className="ai-new-ex-label">{tr('La tua nota')}</span><br />{c.current}</p>
                        <p className="ai-new-ex-muscles"><span className="ai-new-ex-label">{tr('Nota nel JSON')}</span><br />{c.incoming}</p>
                      </div>
                    ))}
                  </div>
                  <div className="ai-footer-actions">
                    <button type="button" className="ai-cta-primary" onClick={handleImportWithNotes}>
                      <Check size={17} />
                      <span>
                        {pendingNoteConflicts.items.some(c => c.replace) ? tr('Sostituisci le selezionate e importa') : tr('Tieni le mie note e importa')}
                      </span>
                    </button>
                    <button type="button" className="ai-subtle-nav-btn" onClick={() => setPendingNoteConflicts(null)}>
                      <span>{tr('Indietro')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Conferma esercizi nuovi */}
              {pendingNewExercises && !pendingNoteConflicts && (
                <div className="ai-new-ex-panel">
                  <p className="ai-new-ex-title">{tr('Vuoi aggiungere questi esercizi al database esercizi?')}</p>
                  <p className="ai-new-ex-text">
                    {tr('Non sono ancora nel tuo database. Se li aggiungi, contano per muscoli, mappa fatica e progressi, e li ritrovi quando crei una scheda.')}
                  </p>
                  <div className="ai-new-ex-list">
                    {pendingNewExercises.map((ex, idx) => (
                      <div key={ex.name} className={`ai-new-ex-card ${ex.selected ? 'selected' : ''}`}>
                        <label className="ai-new-ex-head">
                          <input
                            type="checkbox"
                            checked={ex.selected}
                            disabled={!ex.category}
                            onChange={e => updatePendingExercise(idx, { selected: e.target.checked })}
                          />
                          <span className="ai-new-ex-name">{ex.name}</span>
                        </label>
                        <p className="ai-new-ex-muscles">
                          {ex.category
                            ? <>
                                {tr('Allena')}: <strong>{tr(ex.category)}</strong>
                                {ex.secondaryCategories?.length > 0 && <> · {tr('secondari')}: {ex.secondaryCategories.map(c => tr(c)).join(', ')}</>}
                                {ex.source === 'guess' && <span className="ai-new-ex-guess"> ({tr('stimato dal nome')})</span>}
                              </>
                            : tr('Muscolo non riconosciuto: sceglilo per poterlo aggiungere.')}
                        </p>
                        <div className="ai-new-ex-fields">
                          <label className="ai-new-ex-field">
                            <span className="ai-new-ex-label">{tr('Muscolo principale')}</span>
                            <select
                              className="ai-new-ex-select"
                              value={ex.category || ''}
                              onChange={e => updatePendingExercise(idx, { category: e.target.value })}
                            >
                              {!ex.category && <option value="" disabled>{tr('Scegli')}</option>}
                              {Object.values(EXERCISE_CATEGORIES).map(cat => (
                                <option key={cat} value={cat}>{tr(cat)}</option>
                              ))}
                            </select>
                          </label>
                          <label className="ai-new-ex-field">
                            <span className="ai-new-ex-label">{tr('Attrezzo')}</span>
                            <select
                              className="ai-new-ex-select"
                              value={ex.equipmentType}
                              onChange={e => updatePendingExercise(idx, { equipmentType: e.target.value })}
                            >
                              <option value={EQUIPMENT_TYPES.BARBELL}>{tr('Bilanciere (+2.5kg)')}</option>
                              <option value={EQUIPMENT_TYPES.MACHINE}>{tr('Macchinario / Cavi (+2.5kg)')}</option>
                              <option value={EQUIPMENT_TYPES.DUMBBELL}>{tr('Manubri (+2kg)')}</option>
                            </select>
                          </label>
                        </div>
                        <div className="ai-new-ex-field">
                          <span className="ai-new-ex-label">{tr('Muscoli secondari')}</span>
                          <div className="ai-new-ex-chips">
                            {Object.values(EXERCISE_CATEGORIES).filter(cat => cat !== ex.category).map(cat => {
                              const active = (ex.secondaryCategories || []).includes(cat);
                              return (
                                <button
                                  key={cat}
                                  type="button"
                                  className={`ai-new-ex-chip ${active ? 'active' : ''}`}
                                  aria-pressed={active}
                                  onClick={() => toggleSecondary(idx, cat)}
                                >
                                  {tr(cat)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="ai-footer-actions">
                    <button
                      type="button"
                      className="ai-cta-primary"
                      disabled={!pendingNewExercises.some(ex => ex.selected && ex.category)}
                      onClick={() => handleImportWithNewExercises(true)}
                    >
                      <Check size={17} />
                      <span>{tr('Aggiungi e importa')}</span>
                    </button>
                    <button type="button" className="ai-btn-secondary" onClick={() => handleImportWithNewExercises(false)}>
                      <span>{tr('Importa senza aggiungerli')}</span>
                    </button>
                    <button type="button" className="ai-subtle-nav-btn" onClick={() => setPendingNewExercises(null)}>
                      <span>{tr('Indietro')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Validation Result */}
              {validationResult && !pendingNewExercises && !pendingNoteConflicts && (
                <div className="ai-validation-feedback">
                  {validationResult.success ? (
                    <div className="ai-success-panel">
                      <div className="ai-success-headline">
                        <Check size={16} className="ai-check-icon" />
                        <span>
                          <strong>{validationResult.stats.templatesCount} {validationResult.stats.templatesCount === 1 ? tr('scheda pronta') : tr('schede pronte')}</strong> ({validationResult.stats.totalExercises} {tr('esercizi')})
                        </span>
                      </div>

                      {validationResult.stats.unknownCount > 0 && (
                        <div className="ai-warning-pill">
                          <AlertTriangle size={13} />
                          <span>
                            {validationResult.stats.unknownCount === 1
                              ? tr('1 esercizio non è nel database: prima di importare ti chiederò se aggiungerlo.')
                              : tr('{n} esercizi non sono nel database: prima di importare ti chiederò se aggiungerli.', { n: validationResult.stats.unknownCount })}
                          </span>
                        </div>
                      )}

                      {/* Lista preview schede */}
                      <div className="ai-validated-cards-list">
                        {validationResult.templates.map((tpl, i) => (
                          <div key={i} className="ai-validated-card">
                            <div className="ai-validated-card-header">
                              <div className="ai-validated-name">
                                <Dumbbell size={14} color="var(--c-primary)" />
                                <span>{tpl.name}</span>
                              </div>
                              <span className="ai-validated-badge">{tpl.exercises.length} {tr('es.')}</span>
                            </div>
                            <div className="ai-validated-chips">
                              {tpl.exercises.map((ex, exIdx) => (
                                <span key={exIdx} className="ai-mini-chip">
                                  {ex.name}
                                </span>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="ai-error-panel">
                      <AlertTriangle size={15} className="ai-err-icon" />
                      <span>{validationResult.error}</span>
                    </div>
                  )}
                </div>
              )}

              {/* Import Status Toast */}
              {importStatus?.success && (
                <div className="ai-toast-success">
                  <Check size={18} />
                  <span>{importStatus.message}</span>
                </div>
              )}

              {/* Action Button */}
              {!pendingNewExercises && !pendingNoteConflicts && (
              <div className="ai-footer-actions">
                <button
                  type="button"
                  className="ai-cta-primary"
                  disabled={!validationResult || !validationResult.success}
                  onClick={handleConfirmImport}
                >
                  <Check size={17} />
                  <span>
                    {validationResult?.success
                      ? tr(validationResult.templates.length === 1 ? 'Salva {n} Scheda in EliteJIM' : 'Salva {n} Schede in EliteJIM', { n: validationResult.templates.length })
                      : tr('Incolla un JSON valido per continuare')}
                  </span>
                </button>
              </div>
              )}

              {/* Mini Guida in basso */}
              <div className="ai-friend-guide-box">
                <p className="ai-friend-guide-title">{tr("Come funziona l'importazione?")}</p>
                <p className="ai-friend-guide-text">
                  {tr("Incolla il codice generato dall'AI o inviato da un amico. Verrà convalidato all'istante verificando tutti gli esercizi del database di EliteJIM e salvato tra le tue schede in 1 click.")}
                </p>
              </div>

            </div>
          ) : (
            /* TAB 3: ESPORTA SCHEDE */
            <div className="ai-tab-pane">
              {templates.length === 0 ? (
                <div className="ai-empty-export-state">
                  <Dumbbell size={28} color="rgba(255,255,255,0.2)" />
                  <p className="ai-empty-export-title">{tr('Nessuna scheda salvata')}</p>
                  <p className="ai-empty-export-text">
                    {tr("Crea una scheda dalla schermata Home o genera un prompt con l'AI per poterla esportare e inviare ai tuoi amici.")}
                  </p>
                </div>
              ) : (
                <>
                  {/* Selettore schede */}
                  <div className="ai-export-header-row">
                    <span className="ai-option-label">
                      Seleziona ({selectedTemplateIds.length}/{templates.length})
                    </span>
                    <button
                      type="button"
                      className="ai-btn-text-action"
                      onClick={handleSelectAllTemplates}
                    >
                      {selectedTemplateIds.length === templates.length ? tr('Deseleziona tutte') : tr('Seleziona tutte')}
                    </button>
                  </div>

                  {/* Lista schede con selezione checkbox */}
                  <div className="ai-export-list">
                    {templates.map(tpl => {
                      const isSelected = selectedTemplateIds.includes(tpl.id);
                      return (
                        <div
                          key={tpl.id}
                          className={`ai-export-item-card ${isSelected ? 'selected' : ''}`}
                          onClick={() => handleToggleTemplateSelect(tpl.id)}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}} // Gestito da onClick genitore
                            className="ai-export-checkbox"
                          />
                          <div className="ai-export-item-info">
                            <span className="ai-export-item-name">{tpl.name}</span>
                            <span className="ai-export-item-meta">
                              {tpl.exercises?.length || 0} {tr('esercizi')} · {tpl.exercises?.reduce((a, e) => a + (Number(e.setsCount) || 0), 0)} {tr('serie')}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Azioni di esportazione */}
                  <div className="ai-export-actions">
                    {typeof navigator !== 'undefined' && !!navigator.share && (
                      <button
                        type="button"
                        className="ai-cta-primary"
                        disabled={exportTemplatesList.length === 0}
                        onClick={handleNativeShareExport}
                      >
                        <Share2 size={16} />
                        <span>{tr('Condividi su WhatsApp / Telegram')}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className={`ai-btn-secondary ${exportCopied ? 'copied' : ''}`}
                      disabled={exportTemplatesList.length === 0}
                      onClick={handleCopyExportJson}
                    >
                      {exportCopied ? <Check size={16} /> : <Copy size={16} />}
                      <span>{exportCopied ? tr('Codice Copiato!') : tr('Copia Codice Schede (JSON)')}</span>
                    </button>

                    <button
                      type="button"
                      className="ai-subtle-nav-btn"
                      disabled={exportTemplatesList.length === 0}
                      onClick={handleDownloadExportJson}
                      style={{ marginTop: '2px' }}
                    >
                      <Download size={14} />
                      <span>{tr('Scarica file .json')}</span>
                    </button>
                  </div>

                  {/* Guida amico */}
                  <div className="ai-friend-guide-box">
                    <p className="ai-friend-guide-title">{tr('Come fa il tuo amico ad usarla?')}</p>
                    <p className="ai-friend-guide-text">
                      {tr('Invia il codice JSON. L\'amico apre EliteJIM →')} <strong>{tr('Impostazioni → Schede AI & Condivisione → Importa')}</strong> {tr('e incolla il testo. La scheda verrà caricata subito sul suo account!')}
                    </p>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
