import React, { useEffect, useState } from 'react';
import { MessageSquareText, Send, Sparkles } from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../context/ToastContext';

const SUGGESTED_PROMPTS = [
  'Where did most of my money go?',
  'Predict my next 30 days.',
  'What happens if my salary is delayed by 15 days?',
  'Why is my financial stress increasing?',
  'Can I afford a ₹5,000 purchase?',
  'Find recurring payments.',
  'Show unusual transactions.',
  'Suggest a recovery plan.',
];

export const AssistantPage: React.FC = () => {
  const { showToast } = useToast();
  const [messages, setMessages] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    api
      .get<{ messages: any[] }>('/api/assistant/history')
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, []);

  const sendQuery = async (textToSend?: string) => {
    const q = (textToSend ?? query).trim();
    if (!q) return;
    if (!textToSend) setQuery('');

    setMessages((prev) => [...prev, { id: `tmp-${Date.now()}`, role: 'user', message: q }]);
    setSending(true);
    try {
      const res = await api.post<{ answer: string; calculation_notes: any }>('/api/assistant/query', { query: q });
      setMessages((prev) => [
        ...prev,
        {
          id: `ans-${Date.now()}`,
          role: 'assistant',
          message: res.answer,
          calculation_notes: res.calculation_notes,
        },
      ]);
    } catch (err: any) {
      showToast(err.message || 'Assistant request failed', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4 h-[calc(100vh-140px)] flex flex-col">
      <div>
        <h1 className="text-2xl font-display font-bold text-white">FINORA AI Financial Assistant</h1>
        <p className="text-xs text-slate-400 mt-1">
          Natural-language queries answered directly from your real transaction records and simulation engines
        </p>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => sendQuery(p)}
            disabled={sending}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/15 border border-white/10 text-xs text-slate-200 transition"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Conversation Box */}
      <div className="flex-1 glass-panel rounded-2xl p-5 overflow-y-auto space-y-4">
        {messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto text-slate-400 text-sm space-y-2">
            <MessageSquareText className="w-8 h-8 text-emerald-400" />
            <p>Ask any question about your spending, 30-day forecast, salary delays, affordability, or recovery plan.</p>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-emerald-500/20 border border-emerald-500/35 text-white'
                    : 'bg-black/45 border border-gold-500/20 text-slate-200'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-gold-300 font-semibold mb-1.5">
                    <Sparkles className="w-3 h-3" /> FINORA Intelligence
                  </div>
                )}
                {m.message}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuery();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ask FINORA AI about your real financial data..."
          className="flex-1 px-4 py-3 rounded-xl bg-black/50 border border-emerald-500/25 text-sm text-white focus:outline-none focus:border-emerald-400"
        />
        <button
          type="submit"
          disabled={sending || !query.trim()}
          className="px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm inline-flex items-center gap-2 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          {sending ? 'Thinking...' : 'Ask'}
        </button>
      </form>
    </div>
  );
};
