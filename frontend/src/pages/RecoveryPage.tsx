import React, { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, CheckCircle2, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

export const RecoveryPage: React.FC = () => {
  const { showToast } = useToast();
  const [plan, setPlan] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [focusGoal, setFocusGoal] = useState('');
  const [weeklyTarget, setWeeklyTarget] = useState('');

  const loadPlan = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<any>('/api/recovery/plan');
      setPlan(res);
    } catch (err: any) {
      showToast(err.message || 'Failed to load recovery plan', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadPlan();
  }, [loadPlan]);

  const regenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.post<any>('/api/recovery/generate', {
        focus_goal: focusGoal.trim() || null,
        target_weekly_reduction_inr: weeklyTarget ? Number(weeklyTarget) : null,
      });
      setPlan(res);
      showToast('Generated fresh personalized recovery roadmap.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to regenerate plan', 'error');
    } finally {
      setLoading(false);
    }
  };

  const toggleWeek = async (idx: number) => {
    if (!plan?.plan_id) return;
    try {
      const res = await api.post<any>(`/api/recovery/plan/${plan.plan_id}/toggle-week/${idx}`);
      setPlan({ ...plan, roadmap: res.roadmap, progress_percent: res.progress_percent });
    } catch (err: any) {
      showToast(err.message || 'Failed to update progress', 'error');
    }
  };

  if (loading) return <LoadingSpinner label="Building personalized recovery strategy..." />;
  if (!plan?.has_data) return <EmptyState />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">Recovery Intelligence</h1>
        <p className="text-xs text-slate-400 mt-1">{plan.disclaimer}</p>
      </div>

      {/* Regenerate Controls */}
      <form onSubmit={regenerate} className="glass-panel rounded-2xl p-4 grid sm:grid-cols-3 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Optional Recovery Goal</label>
          <input
            type="text"
            value={focusGoal}
            onChange={(e) => setFocusGoal(e.target.value)}
            placeholder="e.g. Build ₹15,000 starter buffer"
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          />
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Weekly Spend Reduction Target (₹)</label>
          <input
            type="number"
            min={0}
            value={weeklyTarget}
            onChange={(e) => setWeeklyTarget(e.target.value)}
            placeholder="Auto-calculated if blank"
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
        >
          <RefreshCw className="w-4 h-4" /> Regenerate Roadmap
        </button>
      </form>

      {/* Issue & Root Cause */}
      <div className="glass-panel-gold rounded-2xl p-5 grid md:grid-cols-2 gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-amber-300 font-semibold flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" /> Identified Liquidity Issue
          </div>
          <p className="text-sm text-white mt-1.5">{plan.issue_summary}</p>
        </div>
        <div>
          <div className="text-xs uppercase tracking-wider text-gold-300 font-semibold">Primary Root Cause</div>
          <p className="text-sm text-slate-200 mt-1.5">{plan.root_cause}</p>
        </div>
      </div>

      {/* 4-Week Interactive Roadmap */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-semibold text-white">4-Week Adaptive Recovery Roadmap</h2>
          <span className="text-xs text-emerald-300 font-semibold">{plan.progress_percent}% Complete</span>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-gold-400 transition-all"
            style={{ width: `${plan.progress_percent}%` }}
          />
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          {plan.roadmap.map((step: any, idx: number) => (
            <button
              key={step.week}
              onClick={() => toggleWeek(idx)}
              className={`text-left rounded-2xl p-4 border transition ${
                step.completed
                  ? 'bg-emerald-500/15 border-emerald-500/40'
                  : 'bg-black/35 border-white/10 hover:border-emerald-500/30'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-semibold">
                <span className="text-gold-300">{step.week}</span>
                <CheckCircle2 className={`w-4 h-4 ${step.completed ? 'text-emerald-400' : 'text-slate-600'}`} />
              </div>
              <div className="font-display font-bold text-white text-sm mt-1">{step.title}</div>
              <p className="text-xs text-slate-300 mt-1.5">{step.action}</p>
              <div className="text-[11px] text-emerald-300 mt-2">{step.target_metric}</div>
            </button>
          ))}
        </div>
      </div>

      {/* Actionable Recommendations */}
      <div className="grid md:grid-cols-2 gap-4">
        {plan.recommendations.map((rec: any) => (
          <div key={rec.id} className="glass-panel rounded-2xl p-5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-display font-semibold text-white text-sm">{rec.title}</span>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300">
                {rec.priority} • {rec.timeframe}
              </span>
            </div>
            <p className="text-xs text-slate-300">{rec.recommended_action}</p>
            <div className="text-xs text-emerald-300 font-medium">Estimated Effect: {rec.estimated_effect}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
