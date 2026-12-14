import React, { useState } from 'react';
import { Save, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api } from '../services/api';

export const ProfilePage: React.FC = () => {
  const { user, refreshUser } = useAuth();
  const { showToast } = useToast();

  const [form, setForm] = useState({
    full_name: user?.full_name || '',
    currency: user?.profile?.currency || 'INR',
    declared_monthly_income: user?.profile?.declared_monthly_income ?? '',
    declared_opening_balance: user?.profile?.declared_opening_balance ?? '',
    declared_emergency_reserve: user?.profile?.declared_emergency_reserve ?? '',
    monthly_savings_target: user?.profile?.monthly_savings_target ?? '',
    salary_day_of_month: user?.profile?.salary_day_of_month ?? '',
    risk_tolerance: user?.profile?.risk_tolerance || 'moderate',
    notes: user?.profile?.notes || '',
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/api/auth/profile', {
        full_name: form.full_name,
        currency: form.currency,
        declared_monthly_income: form.declared_monthly_income !== '' ? Number(form.declared_monthly_income) : null,
        declared_opening_balance: form.declared_opening_balance !== '' ? Number(form.declared_opening_balance) : null,
        declared_emergency_reserve:
          form.declared_emergency_reserve !== '' ? Number(form.declared_emergency_reserve) : null,
        monthly_savings_target: form.monthly_savings_target !== '' ? Number(form.monthly_savings_target) : null,
        salary_day_of_month: form.salary_day_of_month !== '' ? Number(form.salary_day_of_month) : null,
        risk_tolerance: form.risk_tolerance,
        notes: form.notes || null,
      });
      await refreshUser();
      showToast('Profile and Digital Twin baseline inputs updated.', 'success');
    } catch (err: any) {
      showToast(err.message || 'Failed to save profile', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">User Profile & Twin Calibration</h1>
        <p className="text-xs text-slate-400 mt-1">
          Optional financial assumptions entered here calibrate your Digital Twin, Simulations, and Health Score
          without inventing bank balances.
        </p>
      </div>

      <form onSubmit={handleSave} className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold-300 font-semibold">
          <UserCheck className="w-4 h-4" /> Account & Financial Parameters
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Full Name</label>
            <input
              type="text"
              value={form.full_name}
              onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Account Email (Read-only)</label>
            <input
              type="text"
              disabled
              value={user?.email || ''}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 text-sm text-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Declared Monthly Income (₹)</label>
            <input
              type="number"
              min={0}
              value={form.declared_monthly_income}
              onChange={(e) => setForm({ ...form, declared_monthly_income: e.target.value })}
              placeholder="Optional"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Opening Bank Balance (₹)</label>
            <input
              type="number"
              value={form.declared_opening_balance}
              onChange={(e) => setForm({ ...form, declared_opening_balance: e.target.value })}
              placeholder="Optional (unverified)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Emergency Reserve (₹)</label>
            <input
              type="number"
              min={0}
              value={form.declared_emergency_reserve}
              onChange={(e) => setForm({ ...form, declared_emergency_reserve: e.target.value })}
              placeholder="Optional"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Salary Day of Month (1–31)</label>
            <input
              type="number"
              min={1}
              max={31}
              value={form.salary_day_of_month}
              onChange={(e) => setForm({ ...form, salary_day_of_month: e.target.value })}
              placeholder="e.g. 1"
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs text-slate-300 mb-1">Financial Context Notes</label>
          <textarea
            rows={3}
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Any personal goals or obligations..."
            className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-emerald-500/20 text-sm text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Calibration'}
        </button>
      </form>
    </div>
  );
};
