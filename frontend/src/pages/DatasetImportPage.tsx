import React, { useCallback, useEffect, useState } from 'react';
import {
  Upload,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  Sparkles,
  Database,
  Eye,
  Trash2,
  RefreshCw,
  X,
  Calendar,
} from 'lucide-react';
import { api, formatINR } from '../services/api';
import { useToast } from '../context/ToastContext';
import { HealthScoreData, OverviewData } from '../types';

interface DatasetCardItem {
  id: number;
  filename: string;
  source_label: string;
  status: string;
  imported_at: string;
  total_rows_in_file: number;
  transaction_count: number;
  imported_rows: number;
  duplicate_rows_skipped: number;
  invalid_rows_skipped: number;
  total_income: number;
  total_expenses: number;
  net_cash_flow: number;
  date_range: {
    start: string | null;
    end: string | null;
  };
}

export const DatasetImportPage: React.FC = () => {
  const { showToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [sourceLabel, setSourceLabel] = useState('Google Pay statement');
  const [preview, setPreview] = useState<any>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [datasets, setDatasets] = useState<DatasetCardItem[]>([]);
  const [workspaceOverview, setWorkspaceOverview] = useState<OverviewData | null>(null);
  const [workspaceHealth, setWorkspaceHealth] = useState<HealthScoreData | null>(null);
  const [loadingDatasets, setLoadingDatasets] = useState(true);
  const [busy, setBusy] = useState(false);

  // View Dataset Modal state
  const [viewDetail, setViewDetail] = useState<any>(null);
  const [viewPage, setViewPage] = useState(1);
  const [loadingView, setLoadingView] = useState(false);

  // Delete Confirmation Modal state
  const [deleteTarget, setDeleteTarget] = useState<DatasetCardItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Replace Dataset Modal state
  const [replaceTarget, setReplaceTarget] = useState<DatasetCardItem | null>(null);
  const [replaceFile, setReplaceFile] = useState<File | null>(null);
  const [replaceSource, setReplaceSource] = useState('');
  const [replacePreview, setReplacePreview] = useState<any>(null);
  const [replaceMapping, setReplaceMapping] = useState<Record<string, string>>({});
  const [replacing, setReplacing] = useState(false);

  const loadWorkspaceDatasets = useCallback(async () => {
    setLoadingDatasets(true);
    try {
      const [dsRes, ovRes, hsRes] = await Promise.all([
        api.get<{ datasets: DatasetCardItem[] }>('/api/datasets'),
        api.get<OverviewData>('/api/dashboard/overview'),
        api.get<HealthScoreData>('/api/dashboard/health-score'),
      ]);
      setDatasets(dsRes.datasets);
      setWorkspaceOverview(ovRes);
      setWorkspaceHealth(hsRes);
    } catch (err: any) {
      showToast(err.message || 'Failed to load datasets', 'error');
    } finally {
      setLoadingDatasets(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadWorkspaceDatasets();
  }, [loadWorkspaceDatasets]);

  const runPreview = async (selectedFile: File, customMapping?: Record<string, string>) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      if (customMapping) {
        fd.append('column_mapping', JSON.stringify(customMapping));
      }
      const res = await api.post<any>('/api/transactions/import/preview', fd);
      setPreview(res);
      if (!customMapping && res.suggested_mapping) {
        const clean: Record<string, string> = {};
        Object.entries(res.suggested_mapping).forEach(([k, v]) => {
          if (v) clean[k] = String(v);
        });
        setMapping(clean);
      }
    } catch (err: any) {
      showToast(err.message || 'CSV preview failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) {
      setFile(f);
      runPreview(f);
    }
  };

  const handleConfirmImport = async () => {
    if (!file) return;
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('source_label', sourceLabel);
      fd.append('column_mapping', JSON.stringify(mapping));
      const res = await api.post<any>('/api/transactions/import', fd);
      showToast(
        `Imported ${res.imported_rows} transactions (${res.duplicate_rows_skipped} duplicates skipped).`,
        'success'
      );
      setPreview(null);
      setFile(null);
      await loadWorkspaceDatasets();
    } catch (err: any) {
      showToast(err.message || 'Import failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStarterImport = async () => {
    setBusy(true);
    try {
      const res = await api.post<any>('/api/transactions/import-starter');
      showToast(
        `Loaded ${res.imported_rows} transactions from finora_bank_statement_dataset.csv (${res.duplicate_rows_skipped} exact duplicates skipped).`,
        'success'
      );
      await loadWorkspaceDatasets();
    } catch (err: any) {
      showToast(err.message || 'Starter import failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  // --- View Dataset ---
  const openViewDataset = async (datasetId: number, page = 1) => {
    setLoadingView(true);
    setViewPage(page);
    try {
      const res = await api.get<any>(`/api/datasets/${datasetId}?page=${page}&page_size=25`);
      setViewDetail(res);
    } catch (err: any) {
      showToast(err.message || 'Failed to load dataset details', 'error');
    } finally {
      setLoadingView(false);
    }
  };

  // --- Delete Dataset ---
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await api.del<any>(`/api/datasets/${deleteTarget.id}`);
      showToast(res.message || 'Dataset deleted and analytics refreshed.', 'success');
      if (viewDetail?.dataset?.id === deleteTarget.id) {
        setViewDetail(null);
      }
      setDeleteTarget(null);
      await loadWorkspaceDatasets();
    } catch (err: any) {
      showToast(err.message || 'Failed to delete dataset', 'error');
    } finally {
      setDeleting(false);
    }
  };

  // --- Replace Dataset ---
  const openReplaceModal = (ds: DatasetCardItem) => {
    setReplaceTarget(ds);
    setReplaceFile(null);
    setReplaceSource(ds.source_label);
    setReplacePreview(null);
    setReplaceMapping({});
  };

  const runReplacePreview = async (
    targetId: number,
    selectedFile: File,
    customMapping?: Record<string, string>
  ) => {
    setReplacing(true);
    try {
      const fd = new FormData();
      fd.append('file', selectedFile);
      if (customMapping) {
        fd.append('column_mapping', JSON.stringify(customMapping));
      }
      const res = await api.post<any>(`/api/datasets/${targetId}/replace/preview`, fd);
      setReplacePreview(res);
      if (!customMapping && res.suggested_mapping) {
        const clean: Record<string, string> = {};
        Object.entries(res.suggested_mapping).forEach(([k, v]) => {
          if (v) clean[k] = String(v);
        });
        setReplaceMapping(clean);
      }
    } catch (err: any) {
      showToast(err.message || 'Replacement preview failed', 'error');
    } finally {
      setReplacing(false);
    }
  };

  const handleConfirmReplace = async () => {
    if (!replaceTarget || !replaceFile) return;
    setReplacing(true);
    try {
      const fd = new FormData();
      fd.append('file', replaceFile);
      fd.append('source_label', replaceSource || replaceTarget.source_label);
      fd.append('column_mapping', JSON.stringify(replaceMapping));
      const res = await api.post<any>(`/api/datasets/${replaceTarget.id}/replace`, fd);
      showToast(
        `Replaced '${replaceTarget.filename}' with '${res.filename}' (${res.imported_rows} transactions imported, analytics recalculated).`,
        'success'
      );
      setReplaceTarget(null);
      setReplaceFile(null);
      setReplacePreview(null);
      await loadWorkspaceDatasets();
    } catch (err: any) {
      showToast(err.message || 'Dataset replacement failed', 'error');
    } finally {
      setReplacing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-display font-bold text-white">Dataset Import & Management</h1>
          <p className="text-xs text-slate-400 mt-1">
            Import, inspect, replace, or delete isolated transaction datasets with full analytics recalculation
          </p>
        </div>
        <button
          onClick={handleStarterImport}
          disabled={busy}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-gold-500/40 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 font-semibold text-xs transition disabled:opacity-50"
        >
          <Sparkles className="w-4 h-4" />
          Load Provided Google Pay Dataset (CSV)
        </button>
      </div>

      {/* Live Workspace Analytics Snapshot */}
      {workspaceOverview && (
        <div className="glass-panel rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-400">Active Workspace Transactions</div>
            <div className="text-lg font-display font-bold text-white mt-0.5">
              {workspaceOverview.transaction_count}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Workspace Income</div>
            <div className="text-lg font-display font-bold text-emerald-300 mt-0.5">
              {formatINR(workspaceOverview.total_income, workspaceOverview.currency)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Workspace Expenses</div>
            <div className="text-lg font-display font-bold text-rose-300 mt-0.5">
              {formatINR(workspaceOverview.total_expenses, workspaceOverview.currency)}
            </div>
          </div>
          <div>
            <div className="text-slate-400">Financial Health Score</div>
            <div className="text-lg font-display font-bold text-gold-300 mt-0.5">
              {workspaceHealth && workspaceOverview.has_data
                ? `${workspaceHealth.score}/100 (${workspaceHealth.category})`
                : 'No Data'}
            </div>
          </div>
        </div>
      )}

      {/* Upload Box */}
      <div className="glass-panel rounded-2xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-emerald-300 font-semibold">
          <Upload className="w-4 h-4" /> Import New CSV Dataset
        </div>
        <div className="grid sm:grid-cols-2 gap-4 items-end">
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">Select CSV Statement File</label>
            <input
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              className="block w-full text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-500 file:text-slate-950 hover:file:bg-emerald-400"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1.5">Data Source Label</label>
            <input
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
            />
          </div>
        </div>
      </div>

      {/* Preview & Column Mapping for New Import */}
      {preview && (
        <div className="glass-panel-gold rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-gold-400" />
              <div>
                <div className="font-display font-bold text-white text-sm">{preview.filename}</div>
                <div className="text-xs text-slate-400">
                  {preview.total_rows} rows • {preview.valid_new_rows} valid new •{' '}
                  {preview.duplicate_rows_detected} duplicates • {preview.invalid_rows_detected} invalid
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  setPreview(null);
                  setFile(null);
                }}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmImport}
                disabled={busy || preview.valid_new_rows === 0}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs disabled:opacity-40"
              >
                <CheckCircle2 className="w-4 h-4" />
                Confirm Import ({preview.valid_new_rows} Rows)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
            {['date', 'time', 'direction', 'description', 'amount', 'category', 'source'].map((field) => (
              <div key={field}>
                <label className="block text-[11px] text-slate-400 mb-1 capitalize">{field}</label>
                <select
                  value={mapping[field] || ''}
                  onChange={(e) => {
                    const updated = { ...mapping, [field]: e.target.value };
                    setMapping(updated);
                    if (file) runPreview(file, updated);
                  }}
                  className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-emerald-500/20 text-xs text-white"
                >
                  <option value="">— None —</option>
                  {preview.columns.map((col: string) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {preview.coverage_warnings?.length > 0 && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-3.5 text-xs text-amber-200 space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" /> Coverage & Limitation Disclosures
              </div>
              {preview.coverage_warnings.map((w: string, i: number) => (
                <p key={i}>• {w}</p>
              ))}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-left text-xs">
              <thead className="bg-white/5 text-slate-400">
                <tr>
                  {preview.columns.map((c: string) => (
                    <th key={c} className="py-2 px-3">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {preview.sample_rows.map((row: any, idx: number) => (
                  <tr key={idx}>
                    {preview.columns.map((c: string) => (
                      <td key={c} className="py-2 px-3 text-slate-300 whitespace-nowrap">
                        {String(row[c] ?? '')}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Current Datasets Section */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs uppercase tracking-widest text-gold-300 font-semibold">
            <Database className="w-4 h-4" /> Current Datasets ({datasets.length})
          </div>
        </div>

        {loadingDatasets ? (
          <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-400">
            Loading imported datasets...
          </div>
        ) : datasets.length === 0 ? (
          <div className="glass-panel rounded-2xl p-8 text-center space-y-3 border border-emerald-500/20">
            <Database className="w-8 h-8 text-emerald-400 mx-auto opacity-80" />
            <h3 className="font-display font-semibold text-white text-base">No Imported Datasets</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Upload a CSV statement above or load the provided Google Pay dataset to populate your Financial Digital
              Twin and predictions.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {datasets.map((ds) => (
              <div
                key={ds.id}
                className="glass-panel rounded-2xl p-5 border border-emerald-500/20 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-display font-bold text-white text-base truncate" title={ds.filename}>
                        {ds.filename}
                      </h3>
                      <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>Source: {ds.source_label}</span>
                        <span>•</span>
                        <span>Imported: {new Date(ds.imported_at).toLocaleString()}</span>
                      </div>
                    </div>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 capitalize ${
                        ds.status === 'completed'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      }`}
                    >
                      {ds.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                    <div className="bg-black/35 rounded-xl p-2.5 border border-white/5">
                      <div className="text-[11px] text-slate-400">Transactions</div>
                      <div className="font-display font-bold text-white text-sm mt-0.5">{ds.transaction_count}</div>
                    </div>
                    <div className="bg-black/35 rounded-xl p-2.5 border border-white/5">
                      <div className="text-[11px] text-slate-400">Total Income</div>
                      <div className="font-display font-bold text-emerald-300 text-sm mt-0.5">
                        {formatINR(ds.total_income)}
                      </div>
                    </div>
                    <div className="bg-black/35 rounded-xl p-2.5 border border-white/5">
                      <div className="text-[11px] text-slate-400">Total Expenses</div>
                      <div className="font-display font-bold text-rose-300 text-sm mt-0.5">
                        {formatINR(ds.total_expenses)}
                      </div>
                    </div>
                    <div className="bg-black/35 rounded-xl p-2.5 border border-white/5">
                      <div className="text-[11px] text-slate-400">Date Range</div>
                      <div className="font-medium text-slate-200 text-[11px] mt-1 flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-gold-400 shrink-0" />
                        <span className="truncate">
                          {ds.date_range.start && ds.date_range.end
                            ? `${ds.date_range.start} → ${ds.date_range.end}`
                            : 'No dates'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                  <button
                    onClick={() => openViewDataset(ds.id, 1)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 hover:border-emerald-500/30 text-xs font-medium text-slate-200 transition"
                  >
                    <Eye className="w-3.5 h-3.5 text-emerald-400" />
                    View Dataset
                  </button>
                  <button
                    onClick={() => openReplaceModal(ds)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gold-500/10 hover:bg-gold-500/20 border border-gold-500/30 text-xs font-medium text-gold-300 transition"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Replace Dataset
                  </button>
                  <button
                    onClick={() => setDeleteTarget(ds)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-xs font-medium text-rose-300 transition ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete Dataset
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* View Dataset Modal */}
      {(viewDetail || loadingView) && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel-gold rounded-3xl max-w-4xl w-full max-h-[88vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-white text-lg">
                  {viewDetail?.dataset?.filename || 'Loading Dataset...'}
                </h2>
                {viewDetail?.dataset && (
                  <p className="text-xs text-slate-400">
                    {viewDetail.dataset.transaction_count} transactions • Income{' '}
                    {formatINR(viewDetail.dataset.total_income)} • Expenses{' '}
                    {formatINR(viewDetail.dataset.total_expenses)}
                  </p>
                )}
              </div>
              <button onClick={() => setViewDetail(null)} className="text-slate-400 hover:text-white p-1">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {loadingView ? (
                <p className="text-xs text-slate-400 text-center py-10">Loading dataset records...</p>
              ) : (
                <>
                  {viewDetail.category_breakdown?.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {viewDetail.category_breakdown.map((c: any) => (
                        <span
                          key={c.category}
                          className="px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-200"
                        >
                          {c.category}: {formatINR(c.amount)}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="overflow-x-auto rounded-xl border border-white/10">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white/5 text-slate-400">
                        <tr>
                          <th className="py-2.5 px-3">Date</th>
                          <th className="py-2.5 px-3">Description</th>
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-3">Direction</th>
                          <th className="py-2.5 px-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {viewDetail.transactions.items.map((t: any) => (
                          <tr key={t.id}>
                            <td className="py-2 px-3 text-slate-300 whitespace-nowrap">
                              {t.tx_date} {t.tx_time ? `(${t.tx_time})` : ''}
                            </td>
                            <td className="py-2 px-3 text-white">{t.description}</td>
                            <td className="py-2 px-3 text-slate-300">{t.category}</td>
                            <td className="py-2 px-3">
                              <span
                                className={t.direction === 'income' ? 'text-emerald-300' : 'text-rose-300'}
                              >
                                {t.direction}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono text-white">
                              {formatINR(t.amount_inr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>
                      Showing page {viewPage} ({viewDetail.transactions.total} total)
                    </span>
                    <div className="flex gap-2">
                      <button
                        disabled={viewPage <= 1}
                        onClick={() => openViewDataset(viewDetail.dataset.id, viewPage - 1)}
                        className="px-3 py-1 rounded-lg bg-white/5 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        disabled={viewPage * 25 >= viewDetail.transactions.total}
                        onClick={() => openViewDataset(viewDetail.dataset.id, viewPage + 1)}
                        className="px-3 py-1 rounded-lg bg-white/5 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Popup */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel rounded-2xl max-w-md w-full p-6 border border-rose-500/40 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="font-display font-bold text-white text-base">Delete Dataset?</h3>
                <p className="text-xs text-slate-300 mt-1">
                  Selected dataset: <span className="font-semibold text-white">{deleteTarget.filename}</span>
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-3.5 text-xs text-rose-100/90 space-y-1">
              <p>
                Deleting this dataset will permanently remove its{' '}
                <span className="font-semibold">{deleteTarget.transaction_count} linked transaction records</span> and
                recalculate your dashboard analytics, health score, and financial predictions.
              </p>
              <p className="text-slate-300">
                Other imported datasets, your user profile, and local project files will NOT be affected.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-medium text-slate-200"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-bold text-xs disabled:opacity-50"
              >
                {deleting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Replace Dataset Modal */}
      {replaceTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="glass-panel-gold rounded-3xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
              <div>
                <h2 className="font-display font-bold text-white text-lg">
                  Replace Dataset: {replaceTarget.filename}
                </h2>
                <p className="text-xs text-slate-400">
                  Preview, validate, and confirm replacement for this dataset ({replaceTarget.transaction_count}{' '}
                  current records)
                </p>
              </div>
              <button
                onClick={() => setReplaceTarget(null)}
                disabled={replacing}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              <div className="grid sm:grid-cols-2 gap-4 items-end">
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Select Replacement CSV File</label>
                  <input
                    type="file"
                    accept=".csv"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setReplaceFile(f);
                        runReplacePreview(replaceTarget.id, f);
                      }
                    }}
                    className="block w-full text-xs text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-gold-500 file:text-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1.5">Updated Source Label</label>
                  <input
                    type="text"
                    value={replaceSource}
                    onChange={(e) => setReplaceSource(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-black/50 border border-emerald-500/25 text-xs text-white"
                  />
                </div>
              </div>

              {replacePreview && (
                <div className="space-y-4 pt-2 border-t border-white/10">
                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-3.5 text-xs text-slate-200 space-y-1">
                    <div className="font-semibold text-emerald-300">Replacement Summary & Validation</div>
                    <div>
                      New file: <span className="text-white font-semibold">{replacePreview.filename}</span> •{' '}
                      {replacePreview.total_rows} rows •{' '}
                      <span className="text-emerald-300 font-semibold">{replacePreview.valid_new_rows} valid</span> •{' '}
                      {replacePreview.duplicate_rows_detected} duplicates skipped •{' '}
                      {replacePreview.invalid_rows_detected} invalid
                    </div>
                    {replacePreview.date_range?.start && (
                      <div className="text-slate-400">
                        Date range: {replacePreview.date_range.start} to {replacePreview.date_range.end}
                      </div>
                    )}
                  </div>

                  {/* Column Mapping */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                    {['date', 'time', 'direction', 'description', 'amount', 'category', 'source'].map((field) => (
                      <div key={field}>
                        <label className="block text-[11px] text-slate-400 mb-1 capitalize">{field}</label>
                        <select
                          value={replaceMapping[field] || ''}
                          onChange={(e) => {
                            const updated = { ...replaceMapping, [field]: e.target.value };
                            setReplaceMapping(updated);
                            if (replaceFile) runReplacePreview(replaceTarget.id, replaceFile, updated);
                          }}
                          className="w-full px-2 py-1.5 rounded-lg bg-black/50 border border-emerald-500/20 text-xs text-white"
                        >
                          <option value="">— None —</option>
                          {replacePreview.columns.map((col: string) => (
                            <option key={col} value={col}>
                              {col}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>

                  {/* Preview Sample Rows */}
                  <div className="overflow-x-auto rounded-xl border border-white/10 max-h-52">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-white/5 text-slate-400">
                        <tr>
                          {replacePreview.columns.map((c: string) => (
                            <th key={c} className="py-2 px-3">
                              {c}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {replacePreview.sample_rows.map((row: any, idx: number) => (
                          <tr key={idx}>
                            {replacePreview.columns.map((c: string) => (
                              <td key={c} className="py-1.5 px-3 text-slate-300 whitespace-nowrap">
                                {String(row[c] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-white/10 flex items-center justify-end gap-2.5">
              <button
                onClick={() => setReplaceTarget(null)}
                disabled={replacing}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                onClick={handleConfirmReplace}
                disabled={replacing || !replacePreview || replacePreview.valid_new_rows === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {replacing ? 'Replacing...' : 'Confirm Replace Dataset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
