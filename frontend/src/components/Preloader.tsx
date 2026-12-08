import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

export default function Preloader() {
  const [show, setShow] = useState(() => {
    if (typeof window === 'undefined') return false;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return false;
    return !sessionStorage.getItem('playora_intro_seen');
  });
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!show) return;
    sessionStorage.setItem('playora_intro_seen', '1');

    const interval = window.setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          window.clearInterval(interval);
          return 100;
        }
        return p + 12;
      });
    }, 65);

    const timer = window.setTimeout(() => setShow(false), 850);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [show]);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ clipPath: 'inset(0% 0% 0% 0%)' }}
          exit={{ clipPath: 'inset(0% 0% 100% 0%)', transition: { duration: 0.65, ease: [0.76, 0, 0.24, 1] } }}
          className="fixed inset-0 z-[10000] flex flex-col items-center justify-center bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#1A4D33] text-white"
        >
          <motion.div
            animate={{ y: [0, -14, 0] }}
            transition={{ repeat: Infinity, duration: 0.9, ease: 'easeInOut' }}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-[#DFFF00] text-[#172A36] shadow-2xl"
          >
            <svg viewBox="0 0 24 24" className="h-8 w-8 fill-none stroke-current" strokeWidth="2.4">
              <circle cx="12" cy="12" r="9" />
              <path d="M5.5 8.5c3 1.5 10 1.5 13 0M5.5 15.5c3-1.5 10-1.5 13 0M12 3v18" />
            </svg>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-5 font-display text-4xl font-bold uppercase tracking-widest sm:text-5xl"
          >
            PLAY<span className="text-[#DFFF00]">ORA</span>
          </motion.h1>
          <p className="mt-1 text-xs font-semibold uppercase tracking-[0.3em] text-white/85">
            Find Your Game. Book Your Space.
          </p>

          <div className="mt-7 h-1.5 w-52 overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-[#DFFF00] transition-all duration-150"
              style={{ width: `${Math.min(progress, 100)}%` }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
