import React, { useEffect, useState } from 'react';
import { Scale, CheckCircle2, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

export const DecisionIntelligencePage: React.FC = () => {
  const { showToast } = useToast();
  const [form, setForm] = useState({
    decision_type: 'purchase_affordability',
    purchase_amount: 5000,
    emi_monthly: 2500,
    emi_months: 6,
    horizon_days: 30,
    priority: 'stability',
  });
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const analyze = async () => {
    setLoading(true);
    try {
      const res = await api.post<any>('/api/decision/analyze', form);
      setResult(res);
    } catch (err: any) {
      showToast(err.message || 'Analysis failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    analyze();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">AI Decision Intelligence</h1>
        <p className="text-xs text-slate-400 mt-1">
          Compare Option A, Option B, and Option C grounded in your observed cash flow and stress profile
        </p>
      </div>

      <div className="glass-panel rounded-2xl p-5 grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-xs text-slate-300 mb-1">Decision Type</label>
          <select
            value={form.decision_type}
            onChange={(e) => setForm({ ...form, decision_type: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          >
            <option value="purchase_affordability">Can I afford a purchase?</option>
            <option value="emi_evaluation">Should I take a new EMI?</option>
            <option value="expense_reduction">Which expense cut helps most?</option>
            <option value="emergency_reserve">How much emergency reserve?</option>
            <option value="delay_purchase">Should I delay a purchase?</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Purchase / Target (₹)</label>
          <input
            type="number"
            min={0}
            value={form.purchase_amount}
            onChange={(e) => setForm({ ...form, purchase_amount: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">EMI Amount (₹/mo)</label>
          <input
            type="number"
            min={0}
            value={form.emi_monthly}
            onChange={(e) => setForm({ ...form, emi_monthly: Number(e.target.value) })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">User Priority</label>
          <select
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/20 text-xs text-white"
          >
            <option value="stability">Liquidity Stability</option>
            <option value="savings">Maximize Savings</option>
            <option value="flexibility">Immediate Flexibility</option>
          </select>
        </div>

        <button
          onClick={analyze}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
        >
          <Scale className="w-4 h-4" />
          {loading ? 'Analyzing...' : 'Compare Options'}
        </button>
      </div>

      {result && (
        <>
          <div className="glass-panel-gold rounded-2xl p-5 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-gold-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-xs uppercase tracking-widest text-gold-300 font-semibold">
                AI Decision Rationale
              </div>
              <p className="text-sm text-white mt-1">{result.recommendation_summary}</p>
            </div>
          </div>

          <div className="grid lg:grid-cols-3 gap-5">
            {result.options.map((opt: any) => {
              const isRec = opt.id === result.recommended_option_id;
              return (
                <div
                  key={opt.id}
                  className={`rounded-2xl p-5 space-y-3 border ${
                    isRec ? 'glass-panel-gold border-gold-400/60' : 'glass-panel border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display font-bold text-white text-sm">{opt.label}</h3>
                    {isRec && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold">
                        <CheckCircle2 className="w-3 h-3" /> Recommended
                      </span>
                    )}
                  </div>
                  <div className="text-xs space-y-1">
                    <div>
                      <span className="text-slate-400">Estimated Cost:</span>{' '}
                      <span className="text-gold-300 font-semibold">{opt.estimated_cost}</span>
                    </div>
                    <div>
                      <span className="text-slate-400">Risk Level:</span>{' '}
                      <span className="text-amber-300 font-semibold">{opt.risk}</span>
                    </div>
                    <p className="text-slate-200 pt-1">{opt.expected_impact}</p>
                  </div>
                  <div className="pt-2 border-t border-white/10 text-xs space-y-1">
                    <div className="text-emerald-300 font-medium">Advantages</div>
                    {opt.advantages.map((a: string, i: number) => (
                      <p key={i} className="text-slate-300">
                        + {a}
                      </p>
                    ))}
                    <div className="text-rose-300 font-medium pt-1">Disadvantages</div>
                    {opt.disadvantages.map((d: string, i: number) => (
                      <p key={i} className="text-slate-400">
                        − {d}
                      </p>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="glass-panel rounded-2xl p-4 text-xs text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">Transparent Assumptions</div>
            {result.assumptions.map((a: string, i: number) => (
              <p key={i}>• {a}</p>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
