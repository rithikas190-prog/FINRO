import React from 'react';
import { Upload, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';

interface EmptyStateProps {
  title?: string;
  description?: string;
  onImportStarter?: () => void;
  importing?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title = 'No Financial Transactions Yet',
  description = 'Your isolated FINORA AI workspace is ready. Import your CSV statement or load the provided Google Pay demo dataset to activate your Digital Twin.',
  onImportStarter,
  importing = false,
}) => (
  <div className="glass-panel rounded-2xl p-8 sm:p-10 text-center max-w-2xl mx-auto my-8 border border-emerald-500/20">
    <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mx-auto mb-4">
      <Sparkles className="w-7 h-7 text-gold-400" />
    </div>
    <h3 className="text-xl font-display font-semibold text-white mb-2">{title}</h3>
    <p className="text-sm text-slate-400 mb-6 leading-relaxed">{description}</p>
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Link
        to="/import"
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
      >
        <Upload className="w-4 h-4" />
        Go to Dataset Import
      </Link>
      {onImportStarter && (
        <button
          onClick={onImportStarter}
          disabled={importing}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-gold-500/40 bg-gold-500/10 hover:bg-gold-500/20 text-gold-300 font-semibold text-sm transition disabled:opacity-50"
        >
          {importing ? 'Importing Dataset...' : 'Load Provided Google Pay Dataset'}
        </button>
      )}
    </div>
  </div>
);
