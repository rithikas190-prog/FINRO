import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Shield, TrendingDown, TrendingUp, Wallet, Calendar } from 'lucide-react';
import { api, formatINR } from '../services/api';
import { ChartsData, HealthScoreData, OverviewData } from '../types';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { EmptyState } from '../components/EmptyState';
import { useToast } from '../context/ToastContext';

const PIE_COLORS = ['#10b981', '#d4af37', '#38bdf8', '#f59e0b', '#a855f7', '#fb7185', '#94a3b8'];

export const DashboardPage: React.FC = () => {
  const { showToast } = useToast();
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [charts, setCharts] = useState<ChartsData | null>(null);
  const [health, setHealth] = useState<HealthScoreData | null>(null);
  const [loading, setLoading] = useState(true);
  const [importingStarter, setImportingStarter] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (startDate) params.set('start_date', startDate);
      if (endDate) params.set('end_date', endDate);
      const q = params.toString() ? `?${params.toString()}` : '';

      const [ov, ch, hs] = await Promise.all([
        api.get<OverviewData>(`/api/dashboard/overview${q}`),
        api.get<ChartsData>(`/api/dashboard/charts${q}`),
        api.get<HealthScoreData>('/api/dashboard/health-score'),
      ]);
      setOverview(ov);
      setCharts(ch);
      setHealth(hs);
    } catch (err: any) {
      showToast(err.message || 'Failed to load dashboard', 'error');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleImportStarter = async () => {
    setImportingStarter(true);
    try {
      const res = await api.post<{ imported_rows: number; duplicate_rows_skipped: number }>(
        '/api/transactions/import-starter'
      );
      showToast(
        `Imported ${res.imported_rows} transactions (${res.duplicate_rows_skipped} exact duplicates skipped).`,
        'success'
      );
      await loadData();
    } catch (err: any) {
      showToast(err.message || 'Starter dataset import failed', 'error');
    } finally {
      setImportingStarter(false);
    }
  };

  if (loading) return <LoadingSpinner label="Computing Financial Intelligence Dashboard..." />;

  if (!overview?.has_data) {
    return <EmptyState onImportStarter={handleImportStarter} importing={importingStarter} />;
  }

  const cur = overview.currency || 'INR';

  return (
    <div className="space-y-6">
      {/* Header & Date Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Financial Command Dashboard</h1>
          <p className="text-xs text-slate-400 mt-1">
            Covering {overview.transaction_count} transactions ({overview.date_range.start} to{' '}
            {overview.date_range.end} • {overview.date_range.days_covered} days)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-2 glass-panel px-3 py-1.5 rounded-xl text-xs">
            <Calendar className="w-3.5 h-3.5 text-emerald-400" />
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-transparent text-slate-200 focus:outline-none"
            />
          </div>
          {(startDate || endDate) && (
            <button
              onClick={() => {
                setStartDate('');
                setEndDate('');
              }}
              className="px-3 py-1.5 rounded-xl text-xs bg-white/5 hover:bg-white/10 text-slate-300"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Data Coverage Notice */}
      {overview.data_coverage_warnings.length > 0 && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-100/90 space-y-1">
            <div className="font-semibold text-amber-300">Data Coverage & Balance Disclosure</div>
            {overview.data_coverage_warnings.map((w, i) => (
              <p key={i}>{w}</p>
            ))}
          </div>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Income</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-display font-bold text-emerald-300 mt-2">
            {formatINR(overview.total_income, cur)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{overview.income_count} inflow records</div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Expenses</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-display font-bold text-rose-300 mt-2">
            {formatINR(overview.total_expenses, cur)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Avg daily: {formatINR(overview.average_daily_spending, cur)}/day
          </div>
        </div>

        <div className="glass-panel rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Net Cash Flow</span>
            <Wallet className="w-4 h-4 text-gold-400" />
          </div>
          <div
            className={`text-2xl font-display font-bold mt-2 ${
              overview.net_cash_flow >= 0 ? 'text-emerald-300' : 'text-amber-300'
            }`}
          >
            {formatINR(overview.net_cash_flow, cur)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            Monthly savings est: {formatINR(overview.monthly_savings_estimate, cur)}/mo
          </div>
        </div>

        <div className="glass-panel-gold rounded-2xl p-5">
          <div className="flex items-center justify-between text-xs text-gold-300">
            <span>Transaction Balance Estimate</span>
            <Shield className="w-4 h-4 text-gold-400" />
          </div>
          <div className="text-2xl font-display font-bold text-white mt-2">
            {formatINR(overview.transaction_balance_estimate, cur)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">{overview.balance_label}</div>
          <div className="text-[11px] text-gold-300/90 mt-1">
            Recurring est: {formatINR(overview.recurring_payment_estimate, cur)}/mo
          </div>
        </div>
      </div>

      {/* Explainable Financial Health Score */}
      {health && (
        <div className="glass-panel rounded-2xl p-6 grid lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-emerald-500/15 pb-5 lg:pb-0 lg:pr-6">
            <div className="text-xs uppercase tracking-widest text-gold-400 font-semibold">
              Explainable Financial Health Score
            </div>
            <div className="flex items-baseline gap-3 mt-3">
              <span className="text-5xl font-display font-bold text-white">{health.score}</span>
              <span className="text-sm text-slate-400">/ 100</span>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                {health.category}
              </span>
            </div>
            <div className="mt-3 text-xs text-slate-400">
              Coverage: {health.data_coverage} • Confidence: {Math.round(health.confidence * 100)}%
            </div>
            <p className="text-[11px] text-slate-500 mt-3 italic">{health.disclaimer}</p>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
              Positive Contributors
            </div>
            {health.positive_factors.length === 0 ? (
              <p className="text-xs text-slate-400">No positive contributors detected yet.</p>
            ) : (
              health.positive_factors.map((f, idx) => (
                <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{f}</span>
                </div>
              ))
            )}
          </div>

          <div className="lg:col-span-4 space-y-2">
            <div className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
              Risk Drivers & Improvements
            </div>
            {health.negative_factors.map((f, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{f}</span>
              </div>
            ))}
            {health.recommended_improvements.slice(0, 2).map((imp, idx) => (
              <div key={`imp-${idx}`} className="text-[11px] text-emerald-200/80 bg-emerald-500/10 rounded-lg p-2 mt-1">
                Tip: {imp}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Charts Grid */}
      {charts && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Income vs Expenses Monthly */}
          <div className="glass-panel rounded-2xl p-5">
            <h3 className="font-display font-semibold text-white mb-1">Income vs Expenses (Monthly)</h3>
            <p className="text-xs text-slate-400 mb-4">Actual monthly inflows vs outflows</p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={charts.income_vs_expense_monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#182b24" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0b1210', borderColor: '#10b98144', borderRadius: 12 }}
                    formatter={(val: any) => formatINR(Number(val), cur)}
                  />
                  <Legend />
                  <Bar dataKey="income" name="Income" fill="#10b981" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="expense" name="Expenses" fill="#f43f5e" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Observed + 30-Day Predicted Trajectory */}
          <div className="glass-panel rounded-2xl p-5">
            <h3 className="font-display font-semibold text-white mb-1">
              Cash Flow Trajectory: Observed vs 30-Day Forecast
            </h3>
            <p className="text-xs text-slate-400 mb-4">
              Solid emerald = historical net flow; dashed gold = model-generated estimate with 80% uncertainty band
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={charts.trajectory}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#182b24" />
                  <XAxis dataKey="date" stroke="#94a3b8" fontSize={11} minTickGap={22} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0b1210', borderColor: '#d4af3744', borderRadius: 12 }}
                    formatter={(val: any) => (val !== null ? formatINR(Number(val), cur) : '—')}
                  />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="upper_band"
                    name="Forecast Upper Band"
                    stroke="none"
                    fill="#d4af37"
                    fillOpacity={0.12}
                  />
                  <Line
                    type="monotone"
                    dataKey="observed_balance_est"
                    name="Observed Net Flow"
                    stroke="#10b981"
                    strokeWidth={2.5}
                    dot={false}
                  />
                  <Line
                    type="monotone"
                    dataKey="predicted_balance_est"
                    name="Predicted Trajectory"
                    stroke="#d4af37"
                    strokeWidth={2.5}
                    strokeDasharray="5 5"
                    dot={false}
                  />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Category Breakdown */}
          <div className="glass-panel rounded-2xl p-5">
            <h3 className="font-display font-semibold text-white mb-1">Category-Wise Spending</h3>
            <p className="text-xs text-slate-400 mb-4">
              Breakdown across hybrid AI + user-corrected categories
            </p>
            <div className="grid sm:grid-cols-2 gap-4 items-center">
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={charts.category_breakdown}
                      dataKey="amount"
                      nameKey="category"
                      innerRadius={48}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {charts.category_breakdown.map((_, idx) => (
                        <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0b1210', borderColor: '#10b98144', borderRadius: 12 }}
                      formatter={(val: any) => formatINR(Number(val), cur)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {charts.category_breakdown.map((c, idx) => (
                  <div key={c.category} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                      />
                      <span className="text-slate-200 truncate">{c.category}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-white font-medium">{formatINR(c.amount, cur)}</span>
                      <span className="text-slate-400 ml-1.5">({c.percentage}%)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Monthly Net Cash Flow & Weekday Spending */}
          <div className="glass-panel rounded-2xl p-5">
            <h3 className="font-display font-semibold text-white mb-1">Daily Spending Pattern by Weekday</h3>
            <p className="text-xs text-slate-400 mb-4">Cumulative expense intensity across days of the week</p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={charts.weekday_pattern}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#182b24" />
                  <XAxis dataKey="day" stroke="#94a3b8" fontSize={12} />
                  <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `₹${Math.round(v / 1000)}k`} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0b1210', borderColor: '#10b98144', borderRadius: 12 }}
                    formatter={(val: any) => formatINR(Number(val), cur)}
                  />
                  <Area
                    type="monotone"
                    dataKey="total_spent"
                    name="Total Spent"
                    stroke="#10b981"
                    fill="#10b981"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
