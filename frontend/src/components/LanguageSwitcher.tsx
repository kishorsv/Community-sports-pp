import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ChevronDown, Globe } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';

export default function LanguageSwitcher({ variant = 'navbar' }: { variant?: 'navbar' | 'menu' }) {
  const { lang, setLang, currentLanguage, languages } = useLanguage();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  if (variant === 'menu') {
    return (
      <div data-no-translate className="flex flex-wrap gap-2">
        {languages.map((item) => (
          <button
            key={item.code}
            type="button"
            onClick={() => setLang(item.code)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              lang === item.code
                ? 'bg-[#DFFF00] text-[#071A12]'
                : 'border border-white/30 bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            {item.nativeName}
          </button>
        ))}
      </div>
    );
  }

  return (
    <div ref={ref} data-no-translate className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Select Language"
        className="flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-white/25"
      >
        <Globe className="h-3.5 w-3.5 text-[#DFFF00]" />
        <span className="max-w-[68px] truncate">{currentLanguage.shortLabel}</span>
        <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 8, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 top-10 z-[105] w-44 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1.5 text-[#172A36] shadow-2xl"
          >
            {languages.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => {
                  setLang(item.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-xs transition hover:bg-[#F3F9F5] ${
                  lang === item.code ? 'bg-[#F3F9F5] font-bold text-[#23833D]' : 'font-medium text-[#172A36]'
                }`}
              >
                <span>
                  {item.nativeName}
                  {item.code !== 'en' && (
                    <span className="ml-1.5 text-[10px] font-normal text-slate-400">({item.name})</span>
                  )}
                </span>
                {lang === item.code && <Check className="h-3.5 w-3.5 text-[#23833D]" />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
