import { useState } from 'react';
import { Activity, ChevronDown, ChevronUp, MapPin, Monitor, Pin, Sparkles } from 'lucide-react';
import { releaseNotesFor } from '../utils/releaseNotes';
import { Sheet } from '../pages/monitoring/Sheet';
import './ReleaseNotes.css';
import { tr } from '../i18n';

const highlights = [
  { icon: Monitor, title: 'EliteJIM Desktop & iCloud', text: 'Interfaccia desktop stile Arc in nero OLED con sincronizzazione automatica del backup su iCloud Drive.' },
  { icon: Activity, title: 'Science Lab, Previsioni & Report', text: 'Standard mondiali automatici per esercizio, ripetizioni attese a +30/60/90g, volume su benchmark e report PDF.' },
  { icon: Pin, title: 'Ponte Desktop ↔ Mobile', text: 'Pinna promemoria, metriche e azioni da Desktop in cima alla Home Mobile e consulta "Cosa non va" sotto la mappa fatica.' },
  { icon: MapPin, title: 'Località retroattive su storico', text: 'Assegna o rimuovi palestra e località sugli allenamenti passati selezionando l’intervallo di date.' },
];
const previousHighlights = [
  { icon: Sparkles, title: 'Anche tutte le novità precedenti', text: 'Splits dinamiche, progressi 1M–Max, diario più rapido e recupero di default a 1:30.' },
];

export default function ReleaseNotes({ onClose, previousVersion }) {
  const [expanded, setExpanded] = useState(false);
  const releases = releaseNotesFor(previousVersion);
  const visibleHighlights = releases.length > 1 ? [...highlights, ...previousHighlights] : highlights;
  return <Sheet title={tr('Novità della versione 1.7')} onClose={onClose} className="release-sheet" footer={<button type="button" className="ej-btn ej-btn--primary release-done" onClick={onClose}>{tr('Continua')}</button>}>
    <div className="release-intro"><span className="release-icon"><Sparkles size={22} /></span><div><p>ELITEJIM 1.7</p><h3>{tr('Desktop, scienza e sintonia con il mobile.')}</h3><span>{tr('Le novità pensate per analizzare, pianificare e allenarti meglio.')}</span></div></div>
    <div className="release-highlights">{visibleHighlights.map(item => <div className="release-highlight" key={item.title}><span className="release-highlight-icon"><item.icon size={19} /></span><div><h4>{tr(item.title)}</h4><p>{tr(item.text)}</p></div></div>)}</div>
    <button type="button" className="release-more" aria-expanded={expanded} aria-controls="release-full-changelog" onClick={() => setExpanded(value => !value)}>{expanded ? tr('Mostra meno') : tr('Scopri di più')}{expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</button>
    {expanded && <div id="release-full-changelog" className="release-full"><h3>{tr('Changelog completo')}</h3>{releases.map(release => <section key={release.version}><h3>{tr('Versione {version}', { version: release.version })}</h3>{release.changes.map(([section, items]) => <section key={section}><h4>{tr(section)}</h4><ul>{items.map(item => <li key={item}>{tr(item)}</li>)}</ul></section>)}</section>)}</div>}
  </Sheet>;
}
