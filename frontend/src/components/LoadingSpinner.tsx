import React from 'react';
import { Loader2 } from 'lucide-react';

export const LoadingSpinner: React.FC<{ label?: string }> = ({ label = 'Analyzing financial intelligence...' }) => (
  <div className="flex flex-col items-center justify-center py-16 gap-3">
    <div className="relative">
      <div className="w-10 h-10 rounded-full border-2 border-emerald-500/20 border-t-emerald-400 animate-spin" />
      <Loader2 className="w-5 h-5 text-gold-400 absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-pulse" />
    </div>
    <p className="text-sm text-slate-400">{label}</p>
  </div>
);
