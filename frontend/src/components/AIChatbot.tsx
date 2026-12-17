import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  RotateCcw,
  X,
  ArrowUpRight,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  LifeBuoy,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { SupportedLang } from '../i18n';
import SmartImage from './SmartImage';
import { FALLBACK_SPORTS_SVG } from '../lib/images';

interface MatchedSlot {
  time_slot_id: number;
  time: string;
  is_peak: boolean;
  price: number;
  status: string;
}

interface MatchedFacility {
  id: number;
  name: string;
  city: string;
  price: number;
  rating?: number;
  image?: string;
  available_date?: string;
  available_slots_count?: number;
  sample_slots?: MatchedSlot[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  matched_facilities?: MatchedFacility[];
  notice?: string | null;
  isError?: boolean;
  failedPrompt?: string;
}

function nowTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function AIChatPanel({
  compact = false,
  onClose,
  maximized = false,
  onToggleMaximize,
}: {
  compact?: boolean;
  onClose?: () => void;
  maximized?: boolean;
  onToggleMaximize?: () => void;
}) {
  const { user } = useAuth();
  const { lang: siteLang } = useLanguage();
  const navigate = useNavigate();

  const welcomeByLang = (code: SupportedLang) => {
    if (user?.role === 'owner') {
      const ownerMsg: Record<SupportedLang, string> = {
        en: `Welcome back, ${user.full_name}! Ask me about today's bookings, verified revenue, popular hours, or facility management.`,
        kn: `ಮರಳಿ ಸ್ವಾಗತ, ${user.full_name}! ಇಂದಿನ ಬುಕಿಂಗ್‌ಗಳು, ಆದಾಯ, ಜನಪ್ರಿಯ ಸಮಯಗಳು ಅಥವಾ ಮೈದಾನ ನಿರ್ವಹಣೆಯ ಬಗ್ಗೆ ಕೇಳಿ.`,
        hi: `वापस स्वागत है, ${user.full_name}! आज की बुकिंग, राजस्व, लोकप्रिय समय या मैदान प्रबंधन के बारे में पूछें।`,
        ta: `மீண்டும் வருக, ${user.full_name}! இன்றைய முன்பதிவுகள், வருவாய், பிரபலமான நேரங்கள் பற்றி கேளுங்கள்.`,
        te: `తిరిగి స్వాగతం, ${user.full_name}! నేటి బుకింగ్‌లు, ఆదాయం, ప్రసిద్ధ సమయాల గురించి అడగండి.`,
        ml: `തിരികെ സ്വാഗതം, ${user.full_name}! ഇന്നത്തെ ബുക്കിംഗുകൾ, വരുമാനം, ഗ്രൗണ്ട് മാനേജ്മെന്റ് എന്നിവയെക്കുറിച്ച് ചോദിക്കൂ.`,
      };
      return ownerMsg[code];
    }
    const playerMsg: Record<SupportedLang, string> = {
      en: "Hi! I'm PLAYORA AI 2.0. Ask me in English, ಕನ್ನಡ, हिन्दी, தமிழ், తెలుగు, or മലയാളം to find grounds, check live slots, compare venues, find teammates, or report an issue.",
      kn: "ನಮಸ್ಕಾರ! ನಾನು PLAYORA AI 2.0. ಮೈದಾನಗಳನ್ನು ಹುಡುಕಲು, ಲೈವ್ ಸ್ಲಾಟ್‌ಗಳನ್ನು ಪರಿಶೀಲಿಸಲು, ತಂಡದ ಸದಸ್ಯರನ್ನು ಹುಡುಕಲು ಕನ್ನಡ ಅಥವಾ ಇತರ ಭಾಷೆಯಲ್ಲಿ ಕೇಳಿ.",
      hi: "नमस्ते! मैं PLAYORA AI 2.0 हूँ। मैदान खोजने, लाइव स्लॉट देखने, तुलना करने या साथी खोजने के लिए हिन्दी या किसी भी भाषा में पूछें।",
      ta: "வணக்கம்! நான் PLAYORA AI 2.0. மைதானங்களைத் தேட, நேரலை நேரங்களைப் பார்க்க, அணி தோழர்களைக் கண்டறிய தமிழில் கேளுங்கள்.",
      te: "నమస్కారం! నేను PLAYORA AI 2.0. మైదానాలు వెతకడానికి, లైవ్ స్లాట్లు చూడటానికి, సహచరులను కనుగొనడానికి తెలుగులో అడగండి.",
      ml: "നമസ്കാരം! ഞാൻ PLAYORA AI 2.0. ഗ്രൗണ്ടുകൾ കണ്ടെത്താനും ലൈവ് സ്ലോട്ടുകൾ പരിശോധിക്കാനും മലയാളത്തിൽ ചോദിക്കൂ.",
    };
    return playerMsg[code];
  };

  const initialWelcome: ChatMessage = {
    id: 'welcome',
    role: 'assistant',
    timestamp: nowTime(),
    content: welcomeByLang(siteLang),
  };

  const [messages, setMessages] = useState<ChatMessage[]>([initialWelcome]);
  const [suggestions, setSuggestions] = useState<string[]>(
    user?.role === 'owner'
      ? ["Show today's bookings & revenue", 'Popular booking hours', 'Check my notifications']
      : [
          'Football grounds in Bengaluru',
          'Show badminton courts under ₹800',
          'Find players for a match',
          'Upcoming events',
        ]
  );
  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [language, setLanguage] = useState<'auto' | SupportedLang>(siteLang);
  const [loading, setLoading] = useState(false);

  // Keep AI assistant reply language & welcome greeting in sync with the website language selector
  useEffect(() => {
    setLanguage(siteLang);
    setMessages((prev) =>
      prev.map((m) => (m.id === 'welcome' ? { ...m, content: welcomeByLang(siteLang) } : m))
    );
  }, [siteLang, user?.id]);
  const [validationError, setValidationError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Voice Assistant
  const [listening, setListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const recognitionRef = useRef<any>(null);

  // Support ticket inline drawer
  const [showSupport, setShowSupport] = useState(false);
  const [ticketForm, setTicketForm] = useState({ subject: '', description: '' });
  const [ticketMsg, setTicketMsg] = useState('');

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const updateScrollButtons = () => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollTop, scrollHeight, clientHeight } = el;
    const hasOverflow = scrollHeight - clientHeight > 12;
    setShowScrollTop(hasOverflow && scrollTop > 48);
    setShowScrollBottom(hasOverflow && scrollHeight - scrollTop - clientHeight > 48);
  };

  const scrollToTop = () => {
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  useEffect(() => {
    if (scrollRef.current) {
      scrollToBottom('smooth');
      const id = window.requestAnimationFrame(updateScrollButtons);
      return () => window.cancelAnimationFrame(id);
    }
  }, [messages, loading]);

  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el || typeof ResizeObserver === 'undefined') {
      updateScrollButtons();
      return;
    }
    const observer = new ResizeObserver(() => updateScrollButtons());
    observer.observe(el);
    if (content) observer.observe(content);
    updateScrollButtons();
    return () => observer.disconnect();
  }, [maximized, compact, showSupport]);

  const getSpeechLocale = (code: string) => {
    if (code === 'kn') return 'kn-IN';
    if (code === 'hi') return 'hi-IN';
    if (code === 'ta') return 'ta-IN';
    if (code === 'te') return 'te-IN';
    if (code === 'ml') return 'ml-IN';
    return 'en-IN';
  };

  const speakText = (text: string) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = getSpeechLocale(language === 'auto' ? siteLang : language);
    window.speechSynthesis.speak(utt);
  };

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      setValidationError('Voice input is not supported in this browser. Please type your question.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = getSpeechLocale(language === 'auto' ? siteLang : language);
    rec.interimResults = false;
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      setListening(false);
    };
    rec.onerror = () => {
      setValidationError('Microphone permission denied or unavailable.');
      setListening(false);
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (rawText: string, appendUserMsg = true) => {
    const text = rawText.trim();
    if (!text) {
      setValidationError('Please enter a message before sending.');
      return;
    }
    if (loading) return;

    setValidationError('');
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome' && !m.isError)
      .slice(-8)
      .map((m) => ({ role: m.role, content: m.content }));

    if (appendUserMsg) {
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', content: text, timestamp: nowTime() },
      ]);
      setInput('');
    } else {
      setMessages((prev) => prev.filter((m) => !m.isError));
    }

    setLoading(true);
    try {
      const res = await apiFetch<{
        session_id?: string;
        reply: string;
        notice?: string | null;
        matched_facilities?: MatchedFacility[];
        suggested_replies?: string[];
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ message: text, history: historyPayload, language, session_id: sessionId }),
      });
      if (res.session_id) setSessionId(res.session_id);

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: nowTime(),
          content: res.reply,
          matched_facilities: res.matched_facilities,
          notice: res.notice,
        },
      ]);
      if (res.suggested_replies?.length) {
        setSuggestions(res.suggested_replies);
      }
      speakText(res.reply);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          timestamp: nowTime(),
          content: err?.message || 'Unable to reach PLAYORA AI right now. Please try again.',
          isError: true,
          failedPrompt: text,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    setTicketMsg('');
    if (!user) {
      setTicketMsg('Please sign in first to submit a tracked support ticket.');
      return;
    }
    try {
      const t = await apiFetch('/ai/support-ticket', {
        method: 'POST',
        body: JSON.stringify(ticketForm),
      });
      setTicketForm({ subject: '', description: '' });
      setShowSupport(false);
      setMessages((prev) => [
        ...prev,
        {
          id: `t-${Date.now()}`,
          role: 'assistant',
          timestamp: nowTime(),
          content: `Support ticket #${t.id} ("${t.subject}") created with status: ${t.status}. Our team will review it shortly.`,
        },
      ]);
    } catch (err: any) {
      setTicketMsg(err.message);
    }
  };

  return (
    <div
      data-lenis-prevent
      className={`flex flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl ${
        maximized
          ? 'h-full'
          : compact
          ? 'h-[min(34rem,calc(100vh-7rem))] max-h-full'
          : 'h-[32rem] sm:h-[36rem]'
      }`}
    >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 bg-gradient-to-r from-[#176B9B] to-[#49A7D9] px-4 py-3 text-white sm:px-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DFFF00] text-[#172A36]">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <p className="font-display text-sm font-bold uppercase tracking-wide">PLAYORA AI 2.0</p>
            <p className="text-[11px] text-white/85">
              {user ? `${user.role.toUpperCase()} Mode · Live DB` : 'Discovery & Booking Assistant'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <select
            data-no-translate
            value={language}
            onChange={(e) => setLanguage(e.target.value as any)}
            aria-label="Chat Language"
            className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-bold text-white focus:outline-none"
          >
            <option value="auto" className="text-[#172A36]">Auto</option>
            <option value="en" className="text-[#172A36]">EN</option>
            <option value="kn" className="text-[#172A36]">ಕನ್ನಡ</option>
            <option value="hi" className="text-[#172A36]">हिन्दी</option>
            <option value="ta" className="text-[#172A36]">தமிழ்</option>
            <option value="te" className="text-[#172A36]">తెలుగు</option>
            <option value="ml" className="text-[#172A36]">മലയാളം</option>
          </select>

          <button
            type="button"
            onClick={() => {
              setTtsEnabled((v) => !v);
              if (ttsEnabled && 'speechSynthesis' in window) window.speechSynthesis.cancel();
            }}
            title={ttsEnabled ? 'Mute Voice Replies' : 'Enable Voice Replies'}
            aria-label="Toggle Text-to-Speech"
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            {ttsEnabled ? <Volume2 className="h-3.5 w-3.5 text-[#DFFF00]" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => setShowSupport((s) => !s)}
            title="Report Issue / Support"
            aria-label="Report Support Issue"
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            <LifeBuoy className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setMessages([initialWelcome]);
              setSessionId(null);
              setValidationError('');
            }}
            title="Clear Chat"
            aria-label="Clear Chat"
            className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>

          {onToggleMaximize && (
            <button
              type="button"
              onClick={onToggleMaximize}
              aria-label={maximized ? 'Minimize Chat' : 'Maximize Chat'}
              className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
            >
              {maximized ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Assistant"
              className="rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Support Ticket Panel */}
      {showSupport && (
        <form onSubmit={handleCreateTicket} className="shrink-0 space-y-2 border-b border-slate-200 bg-amber-50/70 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase text-[#172A36]">Create Real Support Ticket</span>
            <button type="button" onClick={() => setShowSupport(false)} className="text-xs text-slate-500">Close</button>
          </div>
          <input
            required
            value={ticketForm.subject}
            onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
            placeholder="Issue subject (e.g. Booking payment pending)"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-[#172A36]"
          />
          <textarea
            required
            rows={2}
            value={ticketForm.description}
            onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
            placeholder="Describe the booking or facility issue..."
            className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs text-[#172A36]"
          />
          {ticketMsg && <p className="text-xs font-semibold text-rose-600">{ticketMsg}</p>}
          <button type="submit" className="rounded-full bg-[#23833D] px-4 py-1.5 text-xs font-bold text-white">
            Submit Ticket
          </button>
        </form>
      )}

      {/* Messages */}
      <div className="relative flex min-h-0 flex-1 flex-col bg-[#F3F9F5]">
        <div
          ref={scrollRef}
          onScroll={updateScrollButtons}
          data-lenis-prevent
          tabIndex={0}
          role="log"
          aria-live="polite"
          aria-label="Chat messages"
          className="chatbot-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 focus:outline-none"
        >
        <div ref={contentRef} className="space-y-3">
        {messages.map((m) => (
          <motion.div
            key={m.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] whitespace-pre-line rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
                m.role === 'user'
                  ? 'bg-[#176B9B] text-white'
                  : m.isError
                  ? 'border border-rose-200 bg-rose-50 text-rose-800'
                  : 'border border-slate-200 bg-white text-[#172A36]'
              }`}
            >
              <p>{m.content}</p>

              {m.isError && m.failedPrompt && (
                <button
                  type="button"
                  onClick={() => sendMessage(m.failedPrompt!, false)}
                  className="mt-2 inline-flex items-center gap-1 rounded-full bg-rose-600 px-3 py-1 text-xs font-bold text-white"
                >
                  <RotateCcw className="h-3 w-3" /> Retry
                </button>
              )}

              {/* Rich Facility Image Cards */}
              {m.matched_facilities && m.matched_facilities.length > 0 && (
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                  {m.matched_facilities.map((f) => (
                    <div
                      key={f.id}
                      className="overflow-hidden rounded-2xl border border-slate-200 bg-[#F3F9F5] text-xs shadow-sm"
                    >
                      <div className="h-24 w-full">
                        <SmartImage
                          src={f.image || FALLBACK_SPORTS_SVG}
                          alt={f.name}
                          width={500}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="p-2.5">
                        <p className="truncate font-display text-xs font-bold text-[#172A36]">{f.name}</p>
                        <p className="text-[11px] text-slate-500">
                          {f.city} · ₹{Math.round(f.price)}/hr {f.rating ? `· ${f.rating}★` : ''}
                        </p>
                        {f.sample_slots && f.sample_slots.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {f.sample_slots.slice(0, 2).map((sl) => (
                              <button
                                key={sl.time_slot_id}
                                type="button"
                                onClick={() => {
                                  onClose?.();
                                  navigate(`/facilities/${f.id}`);
                                }}
                                className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-[#23833D] ring-1 ring-[#23833D]/30 hover:bg-[#DFFF00]"
                              >
                                {sl.time}
                              </button>
                            ))}
                          </div>
                        )}
                        <Link
                          to={`/facilities/${f.id}`}
                          onClick={onClose}
                          className="mt-2 flex w-full items-center justify-center gap-1 rounded-full bg-[#23833D] py-1.5 text-[11px] font-bold text-white hover:bg-[#1a662e]"
                        >
                          Book Now <ArrowUpRight className="h-3 w-3" />
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {m.notice && <p className="mt-2 text-[11px] text-amber-700">{m.notice}</p>}

              <div className="mt-1.5 flex items-center justify-between gap-3 text-[10px] opacity-65">
                <span>{m.timestamp}</span>
                {m.role === 'assistant' && !m.isError && (
                  <button
                    type="button"
                    onClick={() => handleCopy(m.id, m.content)}
                    className="inline-flex items-center gap-1 hover:opacity-100"
                  >
                    {copiedId === m.id ? <Check className="h-3 w-3 text-[#23833D]" /> : <Copy className="h-3 w-3" />}
                    {copiedId === m.id ? 'Copied' : 'Copy'}
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        ))}

        {loading && (
          <div className="flex items-start">
            <div className="flex items-center gap-1.5 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <span className="h-2 w-2 animate-bounce rounded-full bg-[#49A7D9] [animation-delay:-0.3s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-[#49A7D9] [animation-delay:-0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-[#23833D]" />
            </div>
          </div>
        )}
        </div>
        </div>

        {/* Floating Scroll Controls */}
        {(showScrollTop || showScrollBottom) && (
          <div className="pointer-events-none absolute bottom-3 right-3 z-10 flex flex-col gap-1.5">
            {showScrollTop && (
              <button
                type="button"
                onClick={scrollToTop}
                title="Scroll to top"
                aria-label="Scroll to top of chat"
                className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-[#176B9B] shadow-md backdrop-blur-sm transition hover:bg-[#176B9B] hover:text-white"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
            )}
            {showScrollBottom && (
              <button
                type="button"
                onClick={() => scrollToBottom('smooth')}
                title="Scroll to bottom"
                aria-label="Scroll to bottom of chat"
                className="pointer-events-auto flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-[#176B9B] text-white shadow-md transition hover:bg-[#23833D]"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Contextual Suggested Chips */}
      <div
        data-lenis-prevent
        className="chatbot-scroll flex shrink-0 gap-1.5 overflow-x-auto border-t border-slate-100 bg-white px-4 py-2"
      >
        {suggestions.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => sendMessage(q, true)}
            className="shrink-0 rounded-full border border-slate-200 bg-[#F3F9F5] px-3 py-1 text-[11px] font-semibold text-[#172A36] transition hover:border-[#49A7D9] hover:text-[#176B9B] disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input Bar + Voice Mic */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input, true);
        }}
        className="shrink-0 border-t border-slate-100 bg-white p-3"
      >
        {validationError && <p className="mb-1.5 px-2 text-xs font-medium text-rose-600">{validationError}</p>}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
            title="Voice Input"
            className={`rounded-full p-2.5 transition ${
              listening ? 'animate-pulse bg-rose-500 text-white' : 'bg-[#F3F9F5] text-[#176B9B] hover:bg-slate-200'
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              if (validationError) setValidationError('');
            }}
            placeholder="Ask in English, ಕನ್ನಡ, or हिन्दी..."
            className="flex-1 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] placeholder-slate-400 focus:border-[#49A7D9] focus:outline-none"
          />

          <button
            type="submit"
            disabled={loading}
            aria-label="Send message"
            className="flex items-center gap-1.5 rounded-full bg-[#DFFF00] px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider text-[#172A36] shadow-sm transition hover:bg-[#eaff4d] disabled:cursor-not-allowed disabled:opacity-50 sm:px-5"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </div>
      </form>
    </div>
  );
}

export default function FloatingAIChatbot() {
  const [open, setOpen] = useState(false);
  const [maximized, setMaximized] = useState(false);

  return (
    <>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className={
              maximized
                ? 'fixed inset-3 z-[70] flex flex-col sm:inset-8'
                : 'fixed bottom-20 right-4 z-[60] flex max-h-[calc(100vh-6.5rem)] w-[calc(100vw-2rem)] max-w-md flex-col sm:right-6'
            }
          >
            <AIChatPanel
              compact={!maximized}
              maximized={maximized}
              onToggleMaximize={() => setMaximized((m) => !m)}
              onClose={() => {
                setOpen(false);
                setMaximized(false);
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Close PLAYORA AI Chat' : 'Open PLAYORA AI Chat'}
        className="fixed bottom-5 right-4 z-[60] flex items-center gap-2 rounded-full bg-[#176B9B] px-4 py-3 text-xs font-bold uppercase tracking-wider text-white shadow-2xl ring-2 ring-[#DFFF00]/80 transition hover:scale-105 hover:bg-[#23833D] sm:right-6"
      >
        {open ? <X className="h-4 w-4 text-[#DFFF00]" /> : <MessageCircle className="h-4 w-4 text-[#DFFF00]" />}
        <span>PLAYORA AI</span>
      </button>
    </>
  );
}
