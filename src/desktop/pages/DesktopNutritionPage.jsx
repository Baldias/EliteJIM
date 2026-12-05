import React, { useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { dayTotals } from '../../utils/nutrition';
import { useDesktopAccent, useDesktopState } from '../useDesktopState';
import { computeAdaptiveTdeeAndNutritionCorrelation } from '../analytics/scienceMetrics';
import InfoTip from '../components/InfoTip';
import { locale, tr } from '../../i18n';

export default function DesktopNutritionPage() {
  const state = useDesktopState();
  const accent = useDesktopAccent();
  const [now] = useState(() => Date.now());
  const [windowDays, setWindowDays] = useState(56);

  const data = useMemo(
    () => computeAdaptiveTdeeAndNutritionCorrelation(state, { windowDays, now }),
    [now, state, windowDays],
  );

  const recentDiaryDays = useMemo(() => Object.entries(state.foodDiary || {})
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 14)
    .map(([date, day]) => ({ date, ...dayTotals(day) })), [state.foodDiary]);

  return (
    <div className="dj-page">
      <div className="dj-page-header">
        <div className="dj-page-title-row">
          <h1 className="dj-page-title">{tr('Nutrizione')}</h1>
          <span className="dj-page-datum">{data.loggedDaysCount}g</span>
        </div>
        <div className="dj-tabs">
          {[
            { days: 28, label: tr('28 giorni') },
            { days: 56, label: tr('56 giorni') },
            { days: 90, label: tr('90 giorni') },
          ].map(w => (
            <button key={w.days} type="button" className={`dj-tab ${windowDays === w.days ? 'is-active' : ''}`} onClick={() => setWindowDays(w.days)}>
              {w.label}
            </button>
          ))}
        </div>
      </div>

      <div className="dj-metric-strip">
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">
            <span>{tr('TDEE Stimato')}</span>
            <InfoTip
              title={tr('TDEE Adattivo Reale')}
              text={tr('Calcola il tuo mantenimento energetico reale incrociando le calorie assunte con la variazione del trend peso (~7700 kcal per kg).')}
            />
          </span>
          <span className="dj-kpi-val">{data.adaptiveTdee ? `${data.adaptiveTdee} kcal` : '—'}</span>
          <span className="dj-kpi-hint">{data.targetKcal ? `Target ${data.targetKcal}` : tr('Servono ≥7 gg + pesate')}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Media Intake')}</span>
          <span className="dj-kpi-val">{data.avgKcal ? `${data.avgKcal} kcal` : '—'}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Proteine')}</span>
          <span className="dj-kpi-val">{data.avgProtein ? `${data.avgProtein} g` : '—'}</span>
          <span className="dj-kpi-hint">{data.proteinPerKg ? `${data.proteinPerKg} g/kg` : '—'}</span>
        </div>
        <div className="dj-metric-cell">
          <span className="dj-kpi-label">{tr('Variazione Peso')}</span>
          <span className="dj-kpi-val">
            {data.weeklyWeightChangeKg != null ? `${data.weeklyWeightChangeKg >= 0 ? '+' : ''}${data.weeklyWeightChangeKg} kg/w` : '—'}
          </span>
        </div>
      </div>

      <div className="dj-bento-equal">
        <div className="dj-card">
          <h2 className="dj-card-title">{tr('Peso vs Trend 7g')}</h2>
          {data.weightSeries.length === 0 ? (
            <div className="dj-empty">{tr('Nessuna pesata registrata.')}</div>
          ) : (
            <div style={{ width: '100%', height: 245 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.weightSeries} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#1A1A1E" />
                  <XAxis dataKey="date" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis domain={['auto', 'auto']} stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} unit=" kg" />
                  <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #2A2A30', borderRadius: 8, fontSize: 12 }} />
                  <Line type="monotone" dataKey="kg" name={tr('Peso giorno')} stroke="#8A8A94" dot={{ r: 2 }} strokeWidth={1.2} isAnimationActive={false} />
                  <Line type="monotone" dataKey="trend" name={tr('Trend 7gg')} stroke={accent.color} strokeWidth={2.2} dot={false} isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="dj-card">
          <h2 className="dj-card-title">{tr('Calorie ↔ Overload Rate')}</h2>
          {data.weeklyCorrelation.length === 0 ? (
            <div className="dj-empty">{tr('Dati insufficienti.')}</div>
          ) : (
            <div style={{ width: '100%', height: 245 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={data.weeklyCorrelation} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="#1A1A1E" />
                  <XAxis dataKey="label" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis yAxisId="left" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} />
                  <YAxis yAxisId="right" orientation="right" stroke="#8A8A94" tickLine={false} axisLine={false} fontSize={11} unit="%" />
                  <Tooltip contentStyle={{ background: '#0A0A0A', border: '1px solid #242424', borderRadius: 8, fontSize: 12 }} />
                  <Bar yAxisId="left" dataKey="avgKcal" name={tr('Kcal medie')} fill="#222226" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                  <Line yAxisId="right" type="monotone" dataKey="overloadRate" name="Overload %" stroke={accent.color} strokeWidth={2.2} dot={{ r: 3 }} connectNulls isAnimationActive={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="dj-card">
        <h2 className="dj-card-title">{tr('Diario Recente')}</h2>
        {recentDiaryDays.length === 0 ? (
          <div className="dj-kpi-hint">{tr('Nessun pasto registrato.')}</div>
        ) : (
          <div className="dj-table-wrap">
            <table className="dj-table">
              <thead>
                <tr>
                  <th>{tr('Data')}</th>
                  <th>Kcal</th>
                  <th>{tr('Proteine')}</th>
                  <th>{tr('Carboidrati')}</th>
                  <th>{tr('Grassi')}</th>
                  <th>{tr('Fibre')}</th>
                </tr>
              </thead>
              <tbody>
                {recentDiaryDays.map(d => (
                  <tr key={d.date}>
                    <td style={{ color: 'var(--dj-muted)' }}>{new Date(`${d.date}T12:00:00`).toLocaleDateString(locale(), { weekday: 'short', day: '2-digit', month: 'short' })}</td>
                    <td style={{ fontWeight: 700 }}>{Math.round(d.kcal)}</td>
                    <td>{Math.round(d.protein)} g</td>
                    <td>{Math.round(d.carbs)} g</td>
                    <td>{Math.round(d.fat)} g</td>
                    <td style={{ color: 'var(--dj-dim)' }}>{Math.round(d.fiber)} g</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
