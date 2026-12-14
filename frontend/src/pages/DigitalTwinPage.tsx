import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Cpu, ArrowDownRight, ArrowUpRight, ShieldAlert, TrendingUp, Target, Trash2, Plus } from 'lucide-react';
import { api, formatINR } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

export const DigitalTwinPage: React.FC = () => {
  const { showToast } = useToast();
  const [twin, setTwin] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [goalForm, setGoalForm] = useState({ title: '', target_amount: '', current_amount: '0', priority: 'medium' });

  const loadTwin = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<any>('/api/digital-twin/profile');
      setTwin(data);
    } catch (err: any) {
      showToast(err.message || 'Failed to load Digital Twin', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadTwin();
  }, [loadTwin]);

  const handleAddGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = parseFloat(goalForm.target_amount);
    const cur = parseFloat(goalForm.current_amount || '0');
    if (!goalForm.title.trim() || Number.isNaN(target) || target <= 0) {
      showToast('Provide a valid goal title and positive target amount.', 'warning');
      return;
    }
    try {
      await api.post('/api/digital-twin/goals', {
        title: goalForm.title.trim(),
        target_amount: target,
        current_amount: Number.isNaN(cur) ? 0 : cur,
        priority: goalForm.priority,
      });
      showToast('Goal linked to your Financial Digital Twin.', 'success');
      setGoalForm({ title: '', target_amount: '', current_amount: '0', priority: 'medium' });
      loadTwin();
    } catch (err: any) {
      showToast(err.message || 'Failed to add goal', 'error');
    }
  };

  const handleDeleteGoal = async (id: number) => {
    try {
      await api.del(`/api/digital-twin/goals/${id}`);
      showToast('Goal removed.', 'info');
      loadTwin();
    } catch (err: any) {
      showToast(err.message || 'Failed to remove goal', 'error');
    }
  };

  if (loading) return <LoadingSpinner label="Synchronizing Personal Financial Digital Twin..." />;
  if (!twin?.has_data) return <EmptyState />;

  const core = twin.financial_core;
  const inc = twin.income_flow;
  const exp = twin.expense_flow;
  const risk = twin.risk_signals;
  const proj = twin.future_projection;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Personal Financial Digital Twin</h1>
          <p className="text-xs text-slate-400 mt-1">
            Behavioral Archetype: <span className="text-gold-300 font-semibold">{twin.behavior_archetype}</span>
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
          Live Data Twin Synchronized
        </div>
      </div>

      {/* Animated Multi-Layer Digital Twin Core */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Financial Core */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass-panel-gold rounded-2xl p-6 space-y-4 relative overflow-hidden"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-gold-300 text-xs uppercase tracking-widest font-semibold">
              <Cpu className="w-4 h-4" /> Financial Core
            </div>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300">
              {core.health_category}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-2">
            <div className="bg-black/35 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Health Score</div>
              <div className="text-2xl font-display font-bold text-white">{core.health_score}/100</div>
            </div>
            <div className="bg-black/35 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Stability Index</div>
              <div className="text-2xl font-display font-bold text-emerald-300">
                {core.spending_stability_score}/100
              </div>
            </div>
            <div className="bg-black/35 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Stress Index</div>
              <div className="text-2xl font-display font-bold text-amber-300">{core.stress_score}/100</div>
            </div>
            <div className="bg-black/35 rounded-xl p-3 border border-white/5">
              <div className="text-[11px] text-slate-400">Balance Est.</div>
              <div className="text-lg font-display font-bold text-white">
                {formatINR(core.transaction_balance_estimate)}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400">{core.balance_label}</p>
        </motion.div>

        {/* Income Flow Layer */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08 }}
          className="glass-panel rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-emerald-300 text-xs uppercase tracking-widest font-semibold">
            <ArrowUpRight className="w-4 h-4" /> Income Flow Layer
          </div>
          <div>
            <div className="text-xs text-slate-400">Observed Monthly Inflow Avg</div>
            <div className="text-2xl font-display font-bold text-emerald-300">
              {formatINR(inc.observed_monthly_avg_inr)}/mo
            </div>
            {inc.declared_monthly_income_inr !== null && (
              <div className="text-xs text-slate-300 mt-1">
                Profile declared income: {formatINR(inc.declared_monthly_income_inr)}/mo
              </div>
            )}
          </div>
          <div className="space-y-2 pt-2 border-t border-white/5">
            <div className="text-xs font-medium text-slate-300">Detected Regular Inflows</div>
            {inc.regular_inflow_patterns.length === 0 ? (
              <p className="text-xs text-slate-500">No regular multi-cycle inflow cluster isolated yet.</p>
            ) : (
              inc.regular_inflow_patterns.slice(0, 3).map((r: any, idx: number) => (
                <div key={idx} className="flex justify-between text-xs bg-black/30 rounded-lg px-3 py-2">
                  <span className="text-slate-200">{r.merchant_or_description}</span>
                  <span className="text-emerald-300 font-mono">
                    {formatINR(r.estimated_amount)} • {r.frequency}
                  </span>
                </div>
              ))
            )}
          </div>
        </motion.div>

        {/* Expense Flow Layer */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.16 }}
          className="glass-panel rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-rose-300 text-xs uppercase tracking-widest font-semibold">
            <ArrowDownRight className="w-4 h-4" /> Expense Flow Layer
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="text-[11px] text-slate-400">Observed Monthly</div>
              <div className="text-xl font-display font-bold text-rose-300">
                {formatINR(exp.observed_monthly_avg_inr)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-slate-400">Core (Excl. Spikes)</div>
              <div className="text-xl font-display font-bold text-white">
                {formatINR(exp.core_monthly_excluding_spikes_inr)}
              </div>
            </div>
          </div>
          <div className="space-y-1.5 pt-2 border-t border-white/5">
            <div className="text-xs font-medium text-slate-300">Top Expense Drivers</div>
            {exp.top_categories.slice(0, 4).map((c: any) => (
              <div key={c.category} className="flex justify-between text-xs">
                <span className="text-slate-300">{c.category}</span>
                <span className="text-slate-200 font-mono">{formatINR(c.monthly_avg_inr)}/mo</span>
              </div>
            ))}
          </div>
        </motion.div>
      </div>

      {/* Risk Signals + Future Projection */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-amber-300 text-xs uppercase tracking-widest font-semibold">
            <ShieldAlert className="w-4 h-4" /> Risk Signals & Emergency Reserve Twin
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="bg-black/35 rounded-xl p-3.5 border border-white/5">
              <div className="text-xs text-slate-400">Unusual High-Value Spikes</div>
              <div className="text-lg font-bold text-amber-300 mt-1">
                {risk.anomaly_count} events ({formatINR(risk.anomaly_total_inr)})
              </div>
            </div>
            <div className="bg-black/35 rounded-xl p-3.5 border border-white/5">
              <div className="text-xs text-slate-400">Recommended 3-Month Core Reserve</div>
              <div className="text-lg font-bold text-emerald-300 mt-1">
                {formatINR(risk.recommended_3m_core_reserve_inr)}
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Declared: {risk.declared_emergency_reserve_inr !== null ? formatINR(risk.declared_emergency_reserve_inr) : 'Not entered'}
              </div>
            </div>
          </div>
          <div className="space-y-2">
            {risk.stress_factors.map((f: any) => (
              <div key={f.name} className="text-xs bg-white/[0.03] rounded-xl p-3">
                <div className="flex justify-between font-medium text-white">
                  <span>
                    {f.name} ({f.weight_pct}% weight)
                  </span>
                  <span className="text-amber-300">{f.score}/100</span>
                </div>
                <p className="text-slate-400 mt-1">{f.detail}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center gap-2 text-emerald-300 text-xs uppercase tracking-widest font-semibold">
            <TrendingUp className="w-4 h-4" /> Future Projection & ML Evaluation
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="bg-black/35 rounded-xl p-4 border border-emerald-500/20">
              <div className="text-xs text-slate-400">30-Day Model Projection</div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Pred. Income</span>
                  <span className="text-emerald-300">{formatINR(proj.horizon_30d.predicted_income)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Pred. Expense</span>
                  <span className="text-rose-300">{formatINR(proj.horizon_30d.predicted_expense)}</span>
                </div>
                <div className="flex justify-between font-semibold pt-1 border-t border-white/10">
                  <span className="text-white">Pred. Net</span>
                  <span className="text-gold-300">{formatINR(proj.horizon_30d.predicted_net_cash_flow)}</span>
                </div>
              </div>
            </div>

            <div className="bg-black/35 rounded-xl p-4 border border-gold-500/20">
              <div className="text-xs text-slate-400">90-Day Model Projection</div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex justify-between">
                  <span className="text-slate-400">Pred. Income</span>
                  <span className="text-emerald-300">{formatINR(proj.horizon_90d.predicted_income)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Pred. Expense</span>
                  <span className="text-rose-300">{formatINR(proj.horizon_90d.predicted_expense)}</span>
                </div>
                <div className="flex justify-between font-semibold pt-1 border-t border-white/10">
                  <span className="text-white">Pred. Net</span>
                  <span className="text-gold-300">{formatINR(proj.horizon_90d.predicted_net_cash_flow)}</span>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white/[0.03] rounded-xl p-4 text-xs space-y-1">
            <div className="font-semibold text-white">Model Evaluation Transparency</div>
            <div className="text-slate-300">Active Engine: {proj.horizon_30d.evaluation.chosen_model}</div>
            {proj.horizon_30d.evaluation.baseline_mae_daily_inr !== null && (
              <div className="text-slate-400">
                Holdout Daily MAE — Baseline: ₹{proj.horizon_30d.evaluation.baseline_mae_daily_inr} vs Ridge: ₹
                {proj.horizon_30d.evaluation.ridge_mae_daily_inr} (tested on {proj.horizon_30d.evaluation.holdout_days} days)
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Financial Goals Linked to Twin */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-gold-300 text-xs uppercase tracking-widest font-semibold">
          <Target className="w-4 h-4" /> Financial Goals Linked to Twin
        </div>
        <form onSubmit={handleAddGoal} className="grid sm:grid-cols-5 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-xs text-slate-400 mb-1">Goal Title</label>
            <input
              type="text"
              required
              value={goalForm.title}
              onChange={(e) => setGoalForm({ ...goalForm, title: e.target.value })}
              placeholder="e.g. Emergency Liquid Reserve"
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Target (INR)</label>
            <input
              type="number"
              required
              value={goalForm.target_amount}
              onChange={(e) => setGoalForm({ ...goalForm, target_amount: e.target.value })}
              placeholder="30000"
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Saved So Far</label>
            <input
              type="number"
              value={goalForm.current_amount}
              onChange={(e) => setGoalForm({ ...goalForm, current_amount: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs"
          >
            <Plus className="w-4 h-4" /> Add Goal
          </button>
        </form>

        {twin.goals.length > 0 && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {twin.goals.map((g: any) => (
              <div key={g.id} className="bg-black/35 rounded-xl p-4 border border-white/5 space-y-2">
                <div className="flex justify-between items-start">
                  <div className="font-medium text-sm text-white">{g.title}</div>
                  <button onClick={() => handleDeleteGoal(g.id)} className="text-slate-500 hover:text-rose-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="text-xs text-slate-400">
                  {formatINR(g.current_amount)} / {formatINR(g.target_amount)} ({g.progress_pct}%)
                </div>
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-gold-400"
                    style={{ width: `${Math.min(100, g.progress_pct)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
