import React, { useCallback, useEffect, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FlaskConical, Play, AlertTriangle, Clock } from 'lucide-react';
import { api, formatINR } from '../services/api';
import { useToast } from '../context/ToastContext';

export const SimulationLabPage: React.FC = () => {
  const { showToast } = useToast();

  const [inputs, setInputs] = useState({
    scenario_name: '15-Day Salary Delay Impact',
    horizon_days: 30,
    monthly_income_override: '',
    salary_delay_days: 15,
    unexpected_emergency_expense: 0,
    new_emi_monthly: 0,
    additional_purchase_amount: 0,
    additional_purchase_day: 5,
    expense_change_pct: 0,
    additional_savings_monthly: 0,
    income_change_pct: 0,
    temporary_income_loss_days: 0,
    new_recurring_payment: 0,
    opening_balance_override: '',
  });

  const [result, setResult] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [running, setRunning] = useState(false);

  const loadHistory = useCallback(async () => {
    try {
      const res = await api.get<{ history: any[] }>('/api/simulation/history');
      setHistory(res.history);
    } catch {
      // ignore initial empty history
    }
  }, []);

  const executeRun = async (customInputs = inputs) => {
    setRunning(true);
    try {
      const payload = {
        ...customInputs,
        monthly_income_override:
          customInputs.monthly_income_override !== '' ? Number(customInputs.monthly_income_override) : null,
        opening_balance_override:
          customInputs.opening_balance_override !== '' ? Number(customInputs.opening_balance_override) : null,
      };
      const res = await api.post<any>('/api/simulation/run', payload);
      if (!res.has_data) {
        showToast(res.error || 'Import transactions or provide an income override to simulate.', 'warning');
      } else {
        setResult(res);
        loadHistory();
      }
    } catch (err: any) {
      showToast(err.message || 'Simulation failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  useEffect(() => {
    loadHistory();
    executeRun();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyPreset = (preset: 'delay' | 'purchase' | 'emi' | 'emergency') => {
    const base = {
      ...inputs,
      salary_delay_days: 0,
      unexpected_emergency_expense: 0,
      new_emi_monthly: 0,
      additional_purchase_amount: 0,
      expense_change_pct: 0,
      temporary_income_loss_days: 0,
    };
    if (preset === 'delay') {
      Object.assign(base, { scenario_name: '15-Day Salary Delay', horizon_days: 30, salary_delay_days: 15 });
    } else if (preset === 'purchase') {
      Object.assign(base, {
        scenario_name: '₹10,000 Purchase Shock',
        horizon_days: 30,
        additional_purchase_amount: 10000,
        additional_purchase_day: 5,
      });
    } else if (preset === 'emi') {
      Object.assign(base, { scenario_name: 'New ₹4,000 Monthly EMI', horizon_days: 90, new_emi_monthly: 4000 });
    } else {
      Object.assign(base, {
        scenario_name: '₹15,000 Medical Emergency',
        horizon_days: 60,
        unexpected_emergency_expense: 15000,
      });
    }
    setInputs(base);
    executeRun(base);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Future Simulation Lab</h1>
          <p className="text-xs text-slate-400 mt-1">
            Simulate counterfactual financial shocks across 7, 30, 60, or 90 days against your baseline Digital Twin
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => applyPreset('delay')}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-xs text-slate-200"
          >
            15d Salary Delay
          </button>
          <button
            onClick={() => applyPreset('purchase')}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-xs text-slate-200"
          >
            ₹10,000 Purchase
          </button>
          <button
            onClick={() => applyPreset('emi')}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-xs text-slate-200"
          >
            New ₹4,000 EMI
          </button>
          <button
            onClick={() => applyPreset('emergency')}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-xs text-slate-200"
          >
            ₹15,000 Emergency
          </button>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Scenario Builder Controls */}
        <div className="lg:col-span-4 glass-panel rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-gold-300 text-xs uppercase tracking-widest font-semibold">
            <FlaskConical className="w-4 h-4" /> Scenario Parameters
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Scenario Title</label>
            <input
              type="text"
              value={inputs.scenario_name}
              onChange={(e) => setInputs({ ...inputs, scenario_name: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-300 mb-1">Horizon</label>
            <div className="grid grid-cols-4 gap-2">
              {[7, 30, 60, 90].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setInputs({ ...inputs, horizon_days: d })}
                  className={`py-1.5 rounded-lg text-xs font-semibold border ${
                    inputs.horizon_days === d
                      ? 'bg-emerald-500 text-slate-950 border-emerald-400'
                      : 'bg-black/40 text-slate-300 border-white/10'
                  }`}
                >
                  {d}D
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Salary Delay (Days)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={inputs.salary_delay_days}
                onChange={(e) => setInputs({ ...inputs, salary_delay_days: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Emergency Expense (₹)</label>
              <input
                type="number"
                min={0}
                value={inputs.unexpected_emergency_expense}
                onChange={(e) => setInputs({ ...inputs, unexpected_emergency_expense: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Additional Purchase (₹)</label>
              <input
                type="number"
                min={0}
                value={inputs.additional_purchase_amount}
                onChange={(e) => setInputs({ ...inputs, additional_purchase_amount: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">New Monthly EMI (₹)</label>
              <input
                type="number"
                min={0}
                value={inputs.new_emi_monthly}
                onChange={(e) => setInputs({ ...inputs, new_emi_monthly: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Spend Change (%)</label>
              <input
                type="number"
                min={-80}
                max={200}
                value={inputs.expense_change_pct}
                onChange={(e) => setInputs({ ...inputs, expense_change_pct: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Income Change (%)</label>
              <input
                type="number"
                min={-100}
                max={200}
                value={inputs.income_change_pct}
                onChange={(e) => setInputs({ ...inputs, income_change_pct: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Income Override (₹/mo)</label>
              <input
                type="number"
                min={0}
                placeholder="Optional"
                value={inputs.monthly_income_override}
                onChange={(e) => setInputs({ ...inputs, monthly_income_override: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Starting Cash (₹)</label>
              <input
                type="number"
                placeholder="Optional"
                value={inputs.opening_balance_override}
                onChange={(e) => setInputs({ ...inputs, opening_balance_override: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
              />
            </div>
          </div>

          <button
            onClick={() => executeRun()}
            disabled={running}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-gold-500 text-slate-950 font-bold text-sm disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {running ? 'Simulating Trajectory...' : 'Run Scenario Simulation'}
          </button>
        </div>

        {/* Simulation Results */}
        <div className="lg:col-span-8 space-y-6">
          {result?.has_data && (
            <>
              <div className="grid sm:grid-cols-4 gap-3">
                <div className="glass-panel rounded-2xl p-4">
                  <div className="text-[11px] text-slate-400">Cash Flow Delta</div>
                  <div
                    className={`text-xl font-display font-bold mt-1 ${
                      result.cash_flow_difference >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {formatINR(result.cash_flow_difference)}
                  </div>
                </div>
                <div className="glass-panel rounded-2xl p-4">
                  <div className="text-[11px] text-slate-400">Simulated Ending Est.</div>
                  <div className="text-xl font-display font-bold text-white mt-1">
                    {formatINR(result.simulated_summary.ending_balance_estimate)}
                  </div>
                </div>
                <div className="glass-panel rounded-2xl p-4">
                  <div className="text-[11px] text-slate-400">Scenario Stress Level</div>
                  <div className="text-xl font-display font-bold text-amber-300 mt-1">{result.stress_level}</div>
                </div>
                <div className="glass-panel rounded-2xl p-4">
                  <div className="text-[11px] text-slate-400">Est. Recovery Duration</div>
                  <div className="text-xl font-display font-bold text-gold-300 mt-1">
                    {result.recovery_days_estimate} days
                  </div>
                </div>
              </div>

              <div className="glass-panel rounded-2xl p-5">
                <h3 className="font-display font-semibold text-white mb-1">
                  Baseline vs Simulated Trajectory ({result.horizon_days} Days)
                </h3>
                <p className="text-xs text-slate-400 mb-4">{result.scenario_name}</p>
                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.timeline}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#182b24" />
                      <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} minTickGap={18} />
                      <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0b1210', borderColor: '#10b98144', borderRadius: 12 }}
                        formatter={(val: any) => formatINR(Number(val))}
                      />
                      <Legend />
                      <Line
                        type="monotone"
                        dataKey="baseline_balance"
                        name="Baseline Trajectory"
                        stroke="#10b981"
                        strokeWidth={2.5}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="simulated_balance"
                        name="Simulated Scenario"
                        stroke="#f59e0b"
                        strokeWidth={2.5}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4">
                <div className="glass-panel rounded-2xl p-4 space-y-2">
                  <div className="text-xs font-semibold text-gold-300 uppercase tracking-wider">
                    Transparent Model Assumptions
                  </div>
                  {result.assumptions.map((a: string, i: number) => (
                    <p key={i} className="text-xs text-slate-300">
                      • {a}
                    </p>
                  ))}
                </div>
                <div className="glass-panel rounded-2xl p-4 space-y-2">
                  <div className="text-xs font-semibold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" /> Stress Risk Points
                  </div>
                  {result.risk_points.length === 0 ? (
                    <p className="text-xs text-emerald-300">
                      No negative balance crossover points triggered within this horizon.
                    </p>
                  ) : (
                    result.risk_points.map((rp: any, i: number) => (
                      <div key={i} className="text-xs text-rose-200 bg-rose-500/10 rounded-lg p-2">
                        Day {rp.day} ({rp.date}): {formatINR(rp.simulated_balance)} — {rp.reason}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </>
          )}

          {history.length > 0 && (
            <div className="glass-panel rounded-2xl p-5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-300 uppercase tracking-wider mb-3">
                <Clock className="w-4 h-4 text-emerald-400" /> Recent Saved Simulations
              </div>
              <div className="grid sm:grid-cols-2 gap-2.5">
                {history.slice(0, 4).map((h) => (
                  <div key={h.id} className="bg-black/35 rounded-xl p-3 border border-white/5 text-xs">
                    <div className="font-semibold text-white">{h.scenario_name}</div>
                    <div className="text-slate-400 mt-0.5">
                      {h.horizon_days}D • Stress: <span className="text-amber-300">{h.stress_level}</span> • Delta:{' '}
                      {formatINR(h.results?.cash_flow_difference)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
