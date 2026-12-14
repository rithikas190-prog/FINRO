import React, { useCallback, useEffect, useState } from 'react';
import { GitBranch, ArrowRight, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { useToast } from '../context/ToastContext';

const SCENARIOS = [
  { key: 'current_baseline', label: 'Current Baseline Chain' },
  { key: 'salary_delay_15d', label: '15-Day Salary Delay' },
  { key: 'emergency_shock', label: 'Unexpected Emergency Outflow' },
  { key: 'new_emi_burden', label: 'New Recurring EMI' },
  { key: 'spending_spike', label: 'High-Variance Spending Spike' },
];

export const StressChainPage: React.FC = () => {
  const { showToast } = useToast();
  const [scenarioKey, setScenarioKey] = useState('salary_delay_15d');
  const [chain, setChain] = useState<any>(null);
  const [selectedNode, setSelectedNode] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const loadChain = useCallback(
    async (key: string) => {
      setLoading(true);
      try {
        const res = await api.post<any>('/api/intelligence/stress-chain', { scenario_key: key });
        setChain(res);
        setSelectedNode(res.nodes?.[0] || null);
      } catch (err: any) {
        showToast(err.message || 'Failed to compute stress chain', 'error');
      } finally {
        setLoading(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    loadChain(scenarioKey);
  }, [scenarioKey, loadChain]);

  const statusColor = (status: string) => {
    if (status === 'critical') return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
    if (status === 'stressed' || status === 'warning') return 'border-amber-500/45 bg-amber-500/10 text-amber-200';
    if (status === 'healthy' || status === 'action') return 'border-emerald-500/45 bg-emerald-500/10 text-emerald-200';
    return 'border-white/15 bg-white/[0.03] text-slate-200';
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Financial Stress Chain Intelligence</h1>
          <p className="text-xs text-slate-400 mt-1">
            Explore how an upstream shock propagates across cash flow, recurring bills, reserves, and recovery duration
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((s) => (
            <button
              key={s.key}
              onClick={() => setScenarioKey(s.key)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                scenarioKey === s.key
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-semibold'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {loading || !chain ? (
        <LoadingSpinner label="Tracing causal stress propagation graph..." />
      ) : (
        <>
          {/* Visual Node Chain Graph */}
          <div className="glass-panel rounded-2xl p-6 space-y-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold-300 font-semibold">
                <GitBranch className="w-4 h-4" /> Causal Propagation Graph (Click any node to inspect)
              </div>
              <span className="text-xs px-3 py-1 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Severity: {chain.risk_severity} • Confidence: {Math.round(chain.confidence * 100)}%
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {chain.nodes.map((node: any, idx: number) => (
                <button
                  key={node.id}
                  onClick={() => setSelectedNode(node)}
                  className={`text-left rounded-2xl p-4 border transition-all relative ${statusColor(node.status)} ${
                    selectedNode?.id === node.id ? 'ring-2 ring-gold-400' : ''
                  }`}
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wider opacity-80">
                    <span>{node.role}</span>
                    {idx < chain.nodes.length - 1 && <ArrowRight className="w-3.5 h-3.5 opacity-60" />}
                  </div>
                  <div className="font-display font-bold text-base text-white mt-1">{node.label}</div>
                  <div className="text-sm font-mono mt-1">{node.value}</div>
                  <p className="text-[11px] opacity-85 mt-2 line-clamp-2">{node.detail}</p>
                </button>
              ))}
            </div>

            {selectedNode && (
              <div className="rounded-xl bg-black/45 border border-emerald-500/20 p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-gold-300 font-semibold">Selected Node — {selectedNode.label}:</span>{' '}
                  <span className="text-slate-200">{selectedNode.detail}</span>
                </div>
                <div className="text-emerald-300 font-mono shrink-0">{selectedNode.value}</div>
              </div>
            )}
          </div>

          {/* Root Cause, Consequences, Intervention */}
          <div className="grid lg:grid-cols-3 gap-6">
            <div className="glass-panel rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold text-rose-300 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4" /> Root Cause & Immediate Effects
              </div>
              <p className="text-sm font-medium text-white">{chain.root_cause}</p>
              {chain.intermediate_effects.map((eff: string, i: number) => (
                <p key={i} className="text-xs text-slate-300">
                  • {eff}
                </p>
              ))}
            </div>

            <div className="glass-panel rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                Estimated Downstream Consequences
              </div>
              {chain.possible_downstream_consequences.map((c: string, i: number) => (
                <p key={i} className="text-xs text-slate-300">
                  • {c}
                </p>
              ))}
              <div className="text-xs text-slate-400 pt-2">
                Estimated recovery window: <span className="text-gold-300 font-semibold">~{chain.estimated_recovery_days} days</span>
              </div>
            </div>

            <div className="glass-panel-gold rounded-2xl p-5 space-y-2">
              <div className="text-xs font-semibold text-emerald-300 uppercase tracking-wider flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Recommended Intervention
              </div>
              <p className="text-sm text-white leading-relaxed">{chain.recommended_intervention}</p>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
