import { jsPDF } from 'jspdf';
import { locale } from '../../i18n';

const PALETTES = {
  'science-dark': { bg: [10, 11, 16], card: [18, 22, 30], text: [244, 246, 250], muted: [148, 163, 184], accent: [230, 207, 0], border: [38, 46, 60] },
  'og-dark': { bg: [7, 10, 15], card: [16, 21, 29], text: [244, 246, 250], muted: [148, 163, 184], accent: [0, 180, 230], border: [36, 48, 64] },
  'print-light': { bg: [255, 255, 255], card: [246, 248, 251], text: [15, 23, 42], muted: [100, 116, 139], accent: [0, 126, 167], border: [220, 226, 234] },
};

/**
 * Renders a crisp multi-page A4 Desktop Report PDF via jsPDF.
 */
export function exportDesktopReportPdf(report) {
  const pal = PALETTES[report.config?.themeMode] || PALETTES['science-dark'];
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 40;
  const maxW = pageW - margin * 2;
  let y = margin;

  const paintBg = () => {
    doc.setFillColor(...pal.bg);
    doc.rect(0, 0, pageW, pageH, 'F');
  };

  const ensureSpace = (needed = 60) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      paintBg();
      y = margin;
    }
  };

  const heading = (title) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(...pal.accent);
    doc.text(title, margin, y);
    y += 8;
    doc.setDrawColor(...pal.border);
    doc.line(margin, y, pageW - margin, y);
    y += 14;
  };

  const fmtDate = (t) => new Date(t).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' });

  paintBg();

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...pal.accent);
  doc.text('ELITEJIM DESKTOP SCIENCE REPORT', margin, y);
  y += 22;

  doc.setFontSize(20);
  doc.setTextColor(...pal.text);
  doc.text(report.config?.title || 'Report Atleta EliteJIM', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...pal.muted);
  doc.text(`${fmtDate(report.range.start)} - ${fmtDate(report.range.end)}`, margin, y);
  y += 24;

  // KPI Section
  if (report.kpi) {
    heading('KPI Executive');
    const k = report.kpi;
    const boxes = [
      ['Sedute', String(k.workouts)],
      ['Serie Allenanti', String(k.totalSets)],
      ['Tonnellaggio', `${k.totalTonnage.toLocaleString(locale())} kg`],
      ['Overload Rate', k.overloadRate != null ? `${k.overloadRate}%` : '—'],
      ['PR All-Time', String(k.prCount)],
      ['Streak / Rank', `${k.currentStreak}w · ${k.rankTitle}`],
    ];
    const boxW = (maxW - 16) / 3;
    boxes.forEach((b, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      const bx = margin + col * (boxW + 8);
      const by = y + row * 52;
      doc.setFillColor(...pal.card);
      doc.setDrawColor(...pal.border);
      doc.roundedRect(bx, by, boxW, 44, 6, 6, 'FD');
      doc.setFontSize(8);
      doc.setTextColor(...pal.muted);
      doc.text(b[0], bx + 10, by + 16);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...pal.text);
      doc.text(b[1], bx + 10, by + 34);
      doc.setFont('helvetica', 'normal');
    });
    y += 116;
  }

  // Diagnostics Section
  if (report.diagnostics) {
    heading(`Diagnostica ("Cosa non va") · Health Score ${report.diagnostics.healthScore}/100`);
    const list = report.diagnostics.alerts;
    if (!list.length) {
      doc.setFontSize(10);
      doc.setTextColor(...pal.text);
      doc.text('Nessuna criticita rilevata nel periodo selezionato.', margin, y);
      y += 20;
    } else {
      for (const a of list.slice(0, 12)) {
        const lines = doc.splitTextToSize(`[${a.severity.toUpperCase()}] ${a.title}: ${a.summary} | Azione: ${a.action}`, maxW - 16);
        ensureSpace(lines.length * 13 + 12);
        doc.setFontSize(9.5);
        doc.setTextColor(...pal.text);
        doc.text(lines, margin + 4, y);
        y += lines.length * 13 + 8;
      }
    }
  }

  // Monthly Forecasts
  if (report.forecasts) {
    const ready = report.forecasts.exercises.filter(x => x.status === 'ready').slice(0, 16);
    if (ready.length) {
      heading('Previsioni Mensili sui Carichi');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...pal.muted);
      doc.text('Esercizio', margin, y);
      doc.text('e1RM Attuale', margin + 225, y);
      doc.text('Ritmo / Mese', margin + 315, y);
      doc.text('Atteso +30g', margin + 420, y);
      y += 14;
      doc.setFont('helvetica', 'normal');
      for (const ex of ready) {
        ensureSpace(18);
        doc.setFontSize(9.5);
        doc.setTextColor(...pal.text);
        doc.text(ex.name.slice(0, 36), margin, y);
        doc.text(`${ex.currentE1RM} kg`, margin + 225, y);
        doc.text(`${ex.monthlyPct >= 0 ? '+' : ''}${ex.monthlyPct}%/mese`, margin + 315, y);
        doc.text(`${ex.projections?.d30?.expected ?? '—'} kg`, margin + 420, y);
        y += 16;
      }
      y += 8;
    }
  }

  // Science Summary
  if (report.science) {
    heading('Science Lab & Volumi Muscolari');
    if (report.science.deload) {
      doc.setFontSize(9.5);
      doc.setTextColor(...pal.text);
      doc.text(`Deload Readiness: ${report.science.deload.score}/100 · ACWR: ${report.science.acwr?.current?.acwr ?? '—'}`, margin, y);
      y += 16;
    }
    if (report.science.relativeStrength?.hasFullSbd) {
      doc.text(`DOTS Score: ${report.science.relativeStrength.dots} (SBD ${report.science.relativeStrength.sbdTotal} kg @ ${report.science.relativeStrength.bodyweight} kg)`, margin, y);
      y += 16;
    }
    for (const m of report.science.muscleSummary) {
      if (!m.totalSets) continue;
      ensureSpace(16);
      doc.setFontSize(9);
      doc.setTextColor(...pal.text);
      doc.text(`${m.muscle}: ${m.avgWeeklySets} serie/sett (MEV ${m.mev} / MAV ${m.mav[0]}-${m.mav[1]} / MRV ${m.mrv})`, margin, y);
      y += 14;
    }
    y += 8;
  }

  // Nutrition Summary
  if (report.nutrition) {
    heading('Nutrizione & TDEE Adattivo');
    const n = report.nutrition;
    doc.setFontSize(9.5);
    doc.setTextColor(...pal.text);
    doc.text(`TDEE stimato: ${n.adaptiveTdee ?? '—'} kcal · Intake medio: ${n.avgKcal ?? '—'} kcal · Proteine: ${n.avgProtein ?? '—'} g (${n.proteinPerKg ?? '—'} g/kg)`, margin, y);
    y += 18;
  }

  const filename = `EliteJIM-Desktop-Report-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

/**
 * Exports the clean 4-section executive presentation report to an A4 PDF.
 */
export function exportExecutiveReportPdf(report) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 44;
  const maxW = pageW - margin * 2;
  let y = margin;

  const paintBg = () => {
    doc.setFillColor(8, 8, 8);
    doc.rect(0, 0, pageW, pageH, 'F');
  };

  const ensureSpace = (needed = 50) => {
    if (y + needed > pageH - margin) {
      doc.addPage();
      paintBg();
      y = margin;
    }
  };

  const section = (title) => {
    ensureSpace(44);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(245, 245, 245);
    doc.text(title, margin, y);
    y += 7;
    doc.setDrawColor(36, 36, 36);
    doc.line(margin, y, pageW - margin, y);
    y += 16;
  };

  const fmtDate = (t) => new Date(t).toLocaleDateString(locale(), { day: '2-digit', month: 'short', year: 'numeric' });
  paintBg();

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(142, 142, 147);
  doc.text(`ELITEJIM REPORT · ULTIMI ${report.periodDays} GIORNI`, margin, y);
  y += 22;

  doc.setFontSize(20);
  doc.setTextColor(245, 245, 245);
  doc.text('Sintesi Atleta', margin, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(142, 142, 147);
  doc.text(`${fmtDate(report.range.start)} - ${fmtDate(report.range.end)} · ${report.kpi.workouts} sedute · ${report.kpi.totalSets} serie · Overload ${report.kpi.overloadRate ?? '—'}% · ${report.kpi.prCount} PR`, margin, y);
  y += 28;

  section('1. Progressioni migliori');
  if (!report.topProgressions.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(142, 142, 147);
    doc.text('Nessuna progressione consolidata nel periodo.', margin, y);
    y += 20;
  } else {
    for (const p of report.topProgressions) {
      ensureSpace(20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(245, 245, 245);
      doc.text(p.name, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(142, 142, 147);
      doc.text(`${p.firstE1rm} -> ${p.latestE1rm} kg (+${p.deltaPct}% · ${p.sessions} sedute)`, margin + 230, y);
      y += 18;
    }
    y += 10;
  }

  section('2. Esercizi a rischio stallo');
  if (!report.stallRisks.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(142, 142, 147);
    doc.text('Nessuno stallo tra gli esercizi consolidati.', margin, y);
    y += 20;
  } else {
    for (const s of report.stallRisks) {
      ensureSpace(20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(245, 245, 245);
      doc.text(s.name, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(142, 142, 147);
      doc.text(`${s.latestE1rm} kg e1RM · ${s.reason}`, margin + 230, y);
      y += 18;
    }
    y += 10;
  }

  section('3. Mancanze di serie settimanali (< MEV)');
  if (!report.volumeGaps.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(142, 142, 147);
    doc.text('Tutti i distretti principali raggiungono il MEV.', margin, y);
    y += 20;
  } else {
    for (const g of report.volumeGaps) {
      ensureSpace(20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(245, 245, 245);
      doc.text(g.muscle, margin, y);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(142, 142, 147);
      doc.text(`${g.avgWeekly} / ${g.mev} serie/sett (mancano ~${Math.ceil(g.gap)} serie)`, margin + 230, y);
      y += 18;
    }
    y += 10;
  }

  section("4. Piano d'azione");
  for (const step of report.actionPlan) {
    const lines = doc.splitTextToSize(`${step.priority}. ${step.title} — ${step.detail}`, maxW);
    ensureSpace(lines.length * 14 + 10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(245, 245, 245);
    doc.text(lines, margin, y);
    y += lines.length * 14 + 8;
  }

  const filename = `EliteJIM-Report-${report.periodDays}g-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
  return filename;
}

