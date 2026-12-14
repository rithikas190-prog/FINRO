import React, { useCallback, useEffect, useState } from 'react';
import { Lightbulb, Repeat, AlertTriangle } from 'lucide-react';
import { api, formatINR } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

export const InsightsPage: React.FC = () => {
  const { showToast } = useToast();
  const [insights, setInsights] = useState<any[]>([]);
  const [recurring, setRecurring] = useState<any[]>([]);
  const [anomalies, setAnomalies] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [insRes, recRes, anomRes] = await Promise.all([
        api.get<{ insights: any[] }>('/api/intelligence/insights'),
        api.get<{ recurring_payments: any[] }>('/api/intelligence/recurring-payments'),
        api.get<any>('/api/intelligence/anomalies'),
      ]);
      setInsights(insRes.insights);
      setRecurring(recRes.recurring_payments);
      setAnomalies(anomRes);
    } catch (err: any) {
      showToast(err.message || 'Failed to load financial insights', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (loading) return <LoadingSpinner label="Running Insight, Recurring & Anomaly Engines..." />;
  if (insights.length === 0 && recurring.length === 0 && !anomalies?.anomalies?.length) {
    return <EmptyState />;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">Financial Insights & Pattern Intelligence</h1>
        <p className="text-xs text-slate-400 mt-1">
          Data-derived insights, recurring payment intervals, and statistical/Isolation Forest anomalies
        </p>
      </div>

      {/* Insights Grid */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold-300 font-semibold">
          <Lightbulb className="w-4 h-4" /> Generated Financial Insights
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          {insights.map((ins, i) => (
            <div key={i} className="glass-panel rounded-2xl p-5 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display font-semibold text-white text-sm">{ins.title}</h3>
                <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 shrink-0">
                  Conf: {Math.round(ins.confidence * 100)}%
                </span>
              </div>
              <p className="text-xs text-slate-300">{ins.explanation}</p>
              <div className="text-xs text-gold-300 font-medium">Impact: {ins.estimated_impact}</div>
              <div className="text-xs text-emerald-200/80 bg-emerald-500/10 rounded-lg p-2.5">
                Suggested Action: {ins.suggested_action}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Recurring Payments */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-emerald-300 font-semibold">
          <Repeat className="w-4 h-4" /> Recurring Payment Intelligence
        </div>
        {recurring.length === 0 ? (
          <div className="glass-panel rounded-2xl p-5 text-xs text-slate-400">
            No multi-cycle recurring payments (3+ regular intervals) detected yet.
          </div>
        ) : (
          <div className="glass-panel rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-white/[0.03] border-b border-white/10 text-slate-400 uppercase">
                  <tr>
                    <th className="py-3 px-4">Merchant / Pattern</th>
                    <th className="py-3 px-4">Classification</th>
                    <th className="py-3 px-4">Est. Amount</th>
                    <th className="py-3 px-4">Frequency</th>
                    <th className="py-3 px-4">Last Observed</th>
                    <th className="py-3 px-4">Next Expected</th>
                    <th className="py-3 px-4">Confidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {recurring.map((r, i) => (
                    <tr key={i}>
                      <td className="py-3 px-4 font-medium text-white">{r.merchant_or_description}</td>
                      <td className="py-3 px-4 text-slate-300">{r.classification_label}</td>
                      <td
                        className={`py-3 px-4 font-mono font-semibold ${
                          r.direction === 'income' ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {formatINR(r.estimated_amount)}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        {r.frequency} ({r.avg_interval_days}d)
                      </td>
                      <td className="py-3 px-4 text-slate-400">{r.last_observed_date}</td>
                      <td className="py-3 px-4 text-gold-300">{r.next_expected_date}</td>
                      <td className="py-3 px-4 text-emerald-300">{Math.round(r.confidence * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      {/* Anomaly Detection */}
      {anomalies && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-amber-300 font-semibold">
              <AlertTriangle className="w-4 h-4" /> Unusual Spending & Anomaly Detection
            </div>
            <span className="text-[11px] text-slate-400">{anomalies.summary.method}</span>
          </div>
          <p className="text-xs text-slate-400">{anomalies.summary.note}</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {anomalies.anomalies.map((a: any) => (
              <div key={a.transaction_id} className="glass-panel rounded-2xl p-4 border border-amber-500/25 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-semibold">{a.label}</span>
                  <span className="text-slate-400">{a.tx_date}</span>
                </div>
                <div className="text-lg font-display font-bold text-white">{formatINR(a.amount_inr)}</div>
                <div className="text-xs text-slate-300">
                  {a.description} • {a.category}
                </div>
                <p className="text-[11px] text-slate-400 pt-1">{a.reason}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
