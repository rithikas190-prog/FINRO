import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Plus, Search, Trash2, Sparkles } from 'lucide-react';
import { api, formatINR } from '../services/api';
import { TransactionItem } from '../types';
import { useToast } from '../context/ToastContext';
import { LoadingSpinner } from '../components/LoadingSpinner';

export const TransactionsPage: React.FC = () => {
  const { showToast } = useToast();
  const [items, setItems] = useState<TransactionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [categories, setCategories] = useState<string[]>([]);
  const [mlStatus, setMlStatus] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [directionFilter, setDirectionFilter] = useState('');
  const [anomaliesOnly, setAnomaliesOnly] = useState(false);

  const [showAdd, setShowAdd] = useState(false);
  const [newTx, setNewTx] = useState({
    tx_date: new Date().toISOString().slice(0, 10),
    direction: 'expense',
    description: '',
    amount_inr: '',
    category: '',
  });

  const fetchTransactions = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ page: String(page), page_size: '25' });
      if (search) p.set('search', search);
      if (categoryFilter) p.set('category', categoryFilter);
      if (directionFilter) p.set('direction', directionFilter);
      if (anomaliesOnly) p.set('anomalies_only', 'true');

      const [txRes, catRes, mlRes] = await Promise.all([
        api.get<{ total: number; items: TransactionItem[] }>(`/api/transactions?${p.toString()}`),
        api.get<{ categories: string[] }>('/api/transactions/categories'),
        api.get<any>('/api/transactions/categorizer-status'),
      ]);
      setItems(txRes.items);
      setTotal(txRes.total);
      setCategories(catRes.categories);
      setMlStatus(mlRes);
    } catch (err: any) {
      showToast(err.message || 'Failed to load transactions', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, directionFilter, anomaliesOnly, showToast]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  const handleCategoryChange = async (txId: number, category: string) => {
    try {
      await api.put(`/api/transactions/${txId}`, { category });
      showToast(`Updated category to ${category} and saved to AI memory.`, 'success');
      fetchTransactions();
    } catch (err: any) {
      showToast(err.message || 'Failed to update category', 'error');
    }
  };

  const handleDelete = async (txId: number) => {
    try {
      await api.del(`/api/transactions/${txId}`);
      showToast('Transaction deleted.', 'info');
      fetchTransactions();
    } catch (err: any) {
      showToast(err.message || 'Delete failed', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(newTx.amount_inr);
    if (!newTx.description.trim() || Number.isNaN(amt) || amt <= 0) {
      showToast('Provide a valid description and positive amount.', 'warning');
      return;
    }
    try {
      await api.post('/api/transactions', {
        tx_date: newTx.tx_date,
        direction: newTx.direction,
        description: newTx.description.trim(),
        amount_inr: amt,
        category: newTx.category || undefined,
      });
      showToast('Transaction added.', 'success');
      setShowAdd(false);
      setNewTx({ ...newTx, description: '', amount_inr: '', category: '' });
      fetchTransactions();
    } catch (err: any) {
      showToast(err.message || 'Create failed', 'error');
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">AI Transaction Intelligence</h1>
          <p className="text-xs text-slate-400 mt-1">
            {total} matching records • Relabeling categories continuously trains your personal categorization memory
          </p>
        </div>
        <button
          onClick={() => setShowAdd(!showAdd)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
        >
          <Plus className="w-4 h-4" />
          Add Transaction
        </button>
      </div>

      {/* ML Categorizer Status */}
      {mlStatus && (
        <div className="glass-panel rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-4 h-4 text-gold-400 shrink-0" />
            <div>
              <span className="font-semibold text-white">Hybrid Categorizer Status:</span>{' '}
              <span className="text-emerald-300">{mlStatus.status}</span> •{' '}
              <span className="text-slate-300">
                {mlStatus.labeled_sample_count} reliable labeled records across {mlStatus.distinct_categories} categories
              </span>
            </div>
          </div>
          <div className="text-slate-400">
            {mlStatus.accuracy !== null
              ? `Holdout Accuracy: ${(mlStatus.accuracy * 100).toFixed(1)}% (F1: ${(mlStatus.f1_weighted * 100).toFixed(1)}%)`
              : mlStatus.note}
          </div>
        </div>
      )}

      {/* Add Form */}
      {showAdd && (
        <form onSubmit={handleCreate} className="glass-panel-gold rounded-2xl p-5 grid sm:grid-cols-5 gap-3 items-end">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Date</label>
            <input
              type="date"
              value={newTx.tx_date}
              onChange={(e) => setNewTx({ ...newTx, tx_date: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Direction</label>
            <select
              value={newTx.direction}
              onChange={(e) => setNewTx({ ...newTx, direction: e.target.value })}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Description</label>
            <input
              type="text"
              required
              value={newTx.description}
              onChange={(e) => setNewTx({ ...newTx, description: e.target.value })}
              placeholder="e.g. Swiggy order"
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Amount (INR)</label>
            <input
              type="number"
              step="0.01"
              required
              value={newTx.amount_inr}
              onChange={(e) => setNewTx({ ...newTx, amount_inr: e.target.value })}
              placeholder="250"
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
          <div className="flex gap-2">
            <button type="submit" className="flex-1 py-2 rounded-xl bg-emerald-500 text-slate-950 font-semibold text-xs">
              Save
            </button>
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-3 py-2 rounded-xl bg-white/5 text-slate-300 text-xs"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="glass-panel rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search merchant or description..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/40 border border-emerald-500/20 text-xs text-white focus:outline-none focus:border-emerald-400"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => {
            setPage(1);
            setCategoryFilter(e.target.value);
          }}
          className="px-3 py-2 rounded-xl bg-black/40 border border-emerald-500/20 text-xs text-white"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={directionFilter}
          onChange={(e) => {
            setPage(1);
            setDirectionFilter(e.target.value);
          }}
          className="px-3 py-2 rounded-xl bg-black/40 border border-emerald-500/20 text-xs text-white"
        >
          <option value="">All Directions</option>
          <option value="expense">Expense</option>
          <option value="income">Income</option>
        </select>
        <label className="flex items-center gap-2 text-xs text-slate-300 px-3 py-2 rounded-xl bg-black/40 border border-emerald-500/20 cursor-pointer">
          <input
            type="checkbox"
            checked={anomaliesOnly}
            onChange={(e) => {
              setPage(1);
              setAnomaliesOnly(e.target.checked);
            }}
            className="accent-emerald-500"
          />
          Unusual transactions only
        </label>
      </div>

      {/* Table */}
      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="glass-panel rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/[0.03] border-b border-emerald-500/15 text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Direction</th>
                  <th className="py-3 px-4">Amount</th>
                  <th className="py-3 px-4">Category (Editable)</th>
                  <th className="py-3 px-4">Confidence</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No transactions match your filters.
                    </td>
                  </tr>
                ) : (
                  items.map((t) => (
                    <tr key={t.id} className="hover:bg-white/[0.02]">
                      <td className="py-3 px-4 whitespace-nowrap text-slate-300">
                        <div>{t.tx_date}</div>
                        <div className="text-[10px] text-slate-500">{t.tx_time || '—'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-white flex items-center gap-1.5">
                          {t.description}
                          {t.is_anomaly && (
                            <span
                              title={t.anomaly_reason || 'Unusual transaction'}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px]"
                            >
                              <AlertTriangle className="w-3 h-3" /> Unusual
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">{t.source}</div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                            t.direction === 'income'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-rose-500/15 text-rose-300'
                          }`}
                        >
                          {t.direction}
                        </span>
                      </td>
                      <td
                        className={`py-3 px-4 font-mono font-semibold ${
                          t.direction === 'income' ? 'text-emerald-300' : 'text-slate-100'
                        }`}
                      >
                        {formatINR(t.amount_inr)}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          value={t.category}
                          onChange={(e) => handleCategoryChange(t.id, e.target.value)}
                          className="px-2.5 py-1 rounded-lg bg-black/50 border border-emerald-500/20 text-xs text-slate-100"
                        >
                          {categories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-slate-400">
                        {Math.round(t.category_confidence * 100)}%
                        <div className="text-[10px] text-slate-500">{t.categorization_method}</div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => handleDelete(t.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                          title="Delete transaction"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-white/5 flex items-center justify-between text-xs text-slate-400">
            <span>
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="px-3 py-1 rounded-lg bg-white/5 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="px-3 py-1 rounded-lg bg-white/5 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
