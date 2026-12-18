import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, X, AlertCircle } from 'lucide-react';
import type { PortfolioFilters } from '../types/banking';

import { apiFetch } from '../utils/api';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
}

interface AssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  activeFilters: PortfolioFilters;
}

const SUGGESTED_QUESTIONS = [
  'Which states show the highest observed default rates and exposure?',
  'Which loan products require the closest monitoring right now?',
  'What happens if household living expenses increase by 15%?',
  'What practical actions can management take to improve loan recovery?',
];

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({
  isOpen,
  onClose,
  activeFilters,
}) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: 'Welcome to the Meridian Trust Bank Credit Risk Assistant. Ask about portfolio default rates, state and product exposures, model evaluation results, Expected Credit Loss (₦), or stress-test implications. All answers are grounded strictly in your uploaded dataset and trained model outputs.',
      timestamp: new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  if (!isOpen) return null;

  const sendMessage = async (textToSend?: string) => {
    const q = (textToSend ?? input).trim();
    if (!q || loading) return;
    setInput('');
    setError(null);
    const userMsg: Message = {
      role: 'user',
      text: q,
      timestamp: new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }),
    };
    const updatedHistory = [...messages, userMsg];
    setMessages(updatedHistory);
    setLoading(true);

    try {
      const res = await apiFetch<{ answer: string; generatedAt: string }>('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          history: updatedHistory.slice(1).map((m) => ({ role: m.role, text: m.text })),
          filters: activeFilters,
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.data.answer,
          timestamp: new Date().toLocaleTimeString('en-NG', { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to retrieve assistant response.');
    } finally {
      setLoading(false);
    }
  };

  const renderLines = (text: string) =>
    text.split('\n').map((line, i) => {
      const trimmed = line.trim();
      if (!trimmed) return <div key={i} className="h-2" />;
      if (trimmed.startsWith('### ') || trimmed.startsWith('## ')) {
        return (
          <div key={i} className="mt-2 font-display text-xs font-semibold text-[#12304A]">
            {trimmed.replace(/^#+\s*/, '')}
          </div>
        );
      }
      const cleanBold = trimmed.split(/\*\*(.*?)\*\*/g).map((part, idx) =>
        idx % 2 === 1 ? (
          <strong key={idx} className="font-semibold text-[#12304A]">
            {part}
          </strong>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      );
      if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
        return (
          <div key={i} className="flex gap-2 pl-1 text-xs leading-relaxed text-[#334155]">
            <span className="text-[#0B6B53]">•</span>
            <span>{cleanBold.slice(0)}</span>
          </div>
        );
      }
      return (
        <p key={i} className="text-xs leading-relaxed text-[#334155]">
          {cleanBold}
        </p>
      );
    });

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#0C2134]/40 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-md flex-col border-l border-[#DDE5EE] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#DDE5EE] bg-[#12304A] px-5 py-4 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0B6B53] text-white">
              <Bot className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-semibold">Banking Risk Assistant</h2>
              <p className="text-[11px] text-white/75">Grounded in live NGN portfolio &amp; ML outputs</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/10 hover:text-white"
            aria-label="Close assistant"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F4F7FA] p-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[90%] rounded-xl px-4 py-3 ${
                  m.role === 'user'
                    ? 'bg-[#12304A] text-white text-xs leading-relaxed'
                    : 'border border-[#DDE5EE] bg-white text-[#12304A]'
                }`}
              >
                {m.role === 'user' ? m.text : renderLines(m.text)}
              </div>
              <span className="mt-1 px-1 text-[10px] text-[#64748B] tabular-nums">{m.timestamp}</span>
            </div>
          ))}

          {loading && (
            <div className="flex items-start">
              <div className="rounded-xl border border-[#DDE5EE] bg-white px-4 py-3 text-xs text-[#5A6B7D]">
                Reviewing portfolio metrics and model results…
              </div>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-[#DC2626]/25 bg-[#DC2626]/5 px-3 py-2.5 text-xs text-[#DC2626]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* Quick prompts */}
        <div className="border-t border-[#DDE5EE] bg-white px-4 py-3">
          <div className="mb-2 text-[11px] font-medium text-[#5A6B7D]">Suggested questions</div>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                onClick={() => void sendMessage(q)}
                disabled={loading}
                className="rounded-md border border-[#DDE5EE] bg-[#F4F7FA] px-2.5 py-1 text-left text-[11px] text-[#12304A] transition-colors hover:border-[#0B6B53] hover:bg-[#0B6B53]/5 disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2 border-t border-[#DDE5EE] bg-white p-4"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about exposure, default drivers, or stress tests…"
            className="flex-1 rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-xs text-[#12304A] placeholder:text-[#94A3B8] focus:border-[#0B6B53] focus:outline-none focus:ring-2 focus:ring-[#0B6B53]/15"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#0B6B53] text-white transition-colors hover:bg-[#095542] disabled:opacity-50"
            aria-label="Send message"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
