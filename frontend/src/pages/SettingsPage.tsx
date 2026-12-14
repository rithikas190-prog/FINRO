import React, { useState } from 'react';
import { Settings, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';

export const SettingsPage: React.FC = () => {
  const { user, refreshUser, logout } = useAuth();
  const { showToast } = useToast();
  const [currency, setCurrency] = useState(user?.profile?.currency || 'INR');
  const [riskTolerance, setRiskTolerance] = useState(user?.profile?.risk_tolerance || 'moderate');
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await api.put('/api/auth/profile', { currency, risk_tolerance: riskTolerance });
      await refreshUser();
      showToast('Workspace preferences saved.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">Workspace Settings</h1>
        <p className="text-xs text-slate-400 mt-1">Configure display currency, risk posture, and security controls</p>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold-300 font-semibold">
          <Settings className="w-4 h-4" /> Display & Intelligence Preferences
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Display Currency</label>
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Risk Tolerance</label>
            <select
              value={riskTolerance}
              onChange={(e) => setRiskTolerance(e.target.value as any)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            >
              <option value="conservative">Conservative</option>
              <option value="moderate">Moderate</option>
              <option value="growth">Growth-Oriented</option>
            </select>
          </div>
        </div>

        <button
          onClick={handleSave}
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-emerald-300 font-semibold">
          <ShieldCheck className="w-4 h-4" /> Security & Privacy Architecture
        </div>
        <p className="text-xs text-slate-300 leading-relaxed">
          Your financial records are isolated strictly to your authenticated user ID, hashed with bcrypt, and protected
          by revocable JWT tokens. FINORA AI never uploads your private transaction ledger to external third-party
          services.
        </p>
        <button
          onClick={logout}
          className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 text-xs font-semibold"
        >
          Revoke Token & Log Out
        </button>
      </div>
    </div>
  );
};
