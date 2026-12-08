import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, LogOut, LayoutDashboard, Bell, Mail, Phone, MapPin, ArrowUpRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import { apiFetch } from '../lib/api';

export default function Navbar() {
  const { user, logout } = useAuth();
  const { status: wsStatus, addListener } = useRealtime();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [unread, setUnread] = useState(0);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 30);
      if (y > 140 && y > lastScrollY.current && !open) {
        setHidden(true);
      } else if (y < lastScrollY.current || y <= 80) {
        setHidden(false);
      }
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [open]);

  useEffect(() => {
    if (!user) {
      setUnread(0);
      return;
    }
    const fetchUnread = () => {
      apiFetch<any[]>('/notifications')
        .then((items) => setUnread(items.filter((n) => !n.is_read).length))
        .catch(() => {});
    };
    fetchUnread();
    const off = addListener('notification.created', () => fetchUnread());
    return off;
  }, [user, addListener]);

  const dashboardPath =
    user?.role === 'admin'
      ? '/dashboard/admin'
      : user?.role === 'owner'
      ? '/dashboard/owner'
      : '/dashboard/player';

  const handleLogout = () => {
    logout();
    setOpen(false);
    navigate('/');
  };

  const navLinks = [
    { label: 'Home', to: '/' },
    { label: 'Explore', to: '/explore' },
    { label: 'Sports', to: '/#sports' },
    { label: 'Community', to: '/community' },
    { label: 'About', to: '/#how-it-works' },
  ];

  const handleNavClick = (to: string) => {
    setOpen(false);
    if (to.startsWith('/#')) {
      const id = to.slice(2);
      if (location.pathname !== '/') {
        navigate('/');
        setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 220);
      } else {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }
    } else {
      navigate(to);
    }
  };

  return (
    <>
      <motion.header
        initial={{ y: -90, opacity: 0 }}
        animate={{ y: hidden ? -110 : 0, opacity: 1 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="fixed left-0 right-0 top-0 z-50 px-3 pt-3 sm:px-6 sm:pt-4"
      >
        <div
          className={`mx-auto flex max-w-7xl items-center justify-between rounded-full border px-4 py-2.5 transition-colors duration-300 sm:px-6 ${
            scrolled
              ? 'border-white/25 bg-[#071A12]/90 shadow-2xl shadow-black/40 backdrop-blur-xl'
              : 'border-white/20 bg-[#071A12]/55 shadow-lg shadow-black/20 backdrop-blur-md'
          }`}
        >
          {/* Left: PLAYORA Logo */}
          <Link to="/" className="group flex items-center gap-2.5">
            <motion.div
              whileHover={{ rotate: 180 }}
              transition={{ duration: 0.5 }}
              className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DFFF00] text-[#172A36] shadow-md"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2.4">
                <circle cx="12" cy="12" r="9" />
                <path d="M5.5 8.5c3 1.5 10 1.5 13 0M5.5 15.5c3-1.5 10-1.5 13 0M12 3v18" />
              </svg>
            </motion.div>
            <span className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
              PLAY<span className="text-[#DFFF00]">ORA</span>
            </span>
          </Link>

          {/* Center Navigation with Stagger & Animated Active Indicator */}
          <nav className="hidden items-center gap-5 lg:flex">
            {navLinks.map((item, idx) => {
              const isActive =
                item.to === '/'
                  ? location.pathname === '/'
                  : !item.to.startsWith('/#') && location.pathname.startsWith(item.to);
              return (
                <motion.button
                  key={item.label}
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * idx, duration: 0.35 }}
                  onClick={() => handleNavClick(item.to)}
                  className="group relative py-1 text-xs font-semibold tracking-wider text-white/90 transition hover:text-[#DFFF00]"
                >
                  {item.label}
                  <span className="absolute bottom-0 left-0 h-0.5 w-0 bg-[#DFFF00] transition-all duration-300 group-hover:w-full" />
                  {isActive && (
                    <motion.span
                      layoutId="navActiveDot"
                      className="absolute -bottom-1 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-[#DFFF00]"
                    />
                  )}
                </motion.button>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2.5">
            {user ? (
              <div className="hidden items-center gap-2 lg:flex">
                <span
                  title={`Real-time WebSocket: ${wsStatus}`}
                  className="flex items-center gap-1.5 rounded-full border border-white/30 bg-white/15 px-3 py-1.5 text-[10px] font-bold uppercase text-white"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      wsStatus === 'connected'
                        ? 'animate-pulse bg-[#DFFF00]'
                        : wsStatus === 'reconnecting'
                        ? 'animate-pulse bg-amber-400'
                        : 'bg-slate-300'
                    }`}
                  />
                  {wsStatus === 'connected' ? 'LIVE' : wsStatus}
                </span>
                {unread > 0 && (
                  <Link
                    to={dashboardPath}
                    className="relative flex items-center justify-center rounded-full border border-white/30 bg-white/15 p-2 text-white"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#DFFF00] text-[10px] font-extrabold text-[#172A36]">
                      {unread}
                    </span>
                  </Link>
                )}
                <Link
                  to={dashboardPath}
                  className="flex items-center gap-1.5 rounded-full bg-[#DFFF00] px-4 py-2 text-xs font-bold tracking-wide text-[#172A36] shadow-md transition hover:scale-105 hover:bg-[#eaff4d]"
                >
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  {user.role === 'admin' ? 'ADMIN' : user.role === 'owner' ? 'OWNER PORTAL' : 'DASHBOARD'}
                </Link>
                <button
                  onClick={handleLogout}
                  className="flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="hidden items-center gap-2 lg:flex">
                <Link
                  to="/login"
                  className="rounded-full px-4 py-2 text-xs font-semibold tracking-wider text-white transition hover:bg-white/15"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className="rounded-full bg-[#DFFF00] px-5 py-2 text-xs font-bold tracking-wider text-[#071A12] shadow-md transition hover:scale-105 hover:bg-[#eaff4d]"
                >
                  Get Started
                </Link>
              </div>
            )}

            {/* Fullscreen Menu Trigger */}
            <button
              onClick={() => setOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-full border border-white/35 bg-white/15 text-white transition hover:bg-[#DFFF00] hover:text-[#172A36]"
              aria-label="Open Fullscreen Menu"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>
      </motion.header>

      {/* FULLSCREEN ANIMATED NAVIGATION OVERLAY */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ clipPath: 'circle(0% at 95% 4%)' }}
            animate={{ clipPath: 'circle(150% at 95% 4%)' }}
            exit={{ clipPath: 'circle(0% at 95% 4%)' }}
            transition={{ duration: 0.55, ease: [0.76, 0, 0.24, 1] }}
            className="fixed inset-0 z-[100] flex flex-col justify-between overflow-y-auto bg-gradient-to-br from-[#071A12] via-[#0F3523] to-[#1A4D33] p-6 text-white sm:p-10"
          >
            {/* Floating Sports Ball Decoration */}
            <motion.div
              animate={{ y: [0, -16, 0], rotate: [0, 8, 0] }}
              transition={{ repeat: Infinity, duration: 5, ease: 'easeInOut' }}
              className="pointer-events-none absolute right-10 top-1/3 hidden h-56 w-56 rounded-full border-4 border-white/25 bg-[#DFFF00]/20 blur-[1px] lg:block"
            />

            <div className="mx-auto flex w-full max-w-7xl items-center justify-between">
              <span className="font-display text-2xl font-bold tracking-tight">
                PLAY<span className="text-[#DFFF00]">ORA</span>
              </span>
              <motion.button
                whileHover={{ rotate: 90, scale: 1.08 }}
                whileTap={{ scale: 0.95 }}
                onClick={() => setOpen(false)}
                className="flex h-12 w-12 items-center justify-center rounded-full bg-[#DFFF00] text-[#172A36] shadow-xl"
                aria-label="Close Menu"
              >
                <X className="h-6 w-6" />
              </motion.button>
            </div>

            <div className="mx-auto my-auto grid w-full max-w-7xl gap-10 py-8 lg:grid-cols-12">
              <div className="space-y-2 lg:col-span-8">
                {navLinks.map((item, idx) => (
                  <motion.div
                    key={item.label}
                    initial={{ opacity: 0, x: -35 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.1 + idx * 0.05, duration: 0.35 }}
                  >
                    <button
                      onClick={() => handleNavClick(item.to)}
                      className="group flex items-center gap-4 font-display text-4xl font-bold uppercase tracking-tight text-white transition hover:text-[#DFFF00] sm:text-6xl"
                    >
                      <span>{item.label}</span>
                      <ArrowUpRight className="h-8 w-8 opacity-0 transition group-hover:translate-x-1 group-hover:opacity-100" />
                    </button>
                  </motion.div>
                ))}
              </div>

              <div className="flex flex-col justify-end space-y-6 lg:col-span-4">
                <div className="flex flex-wrap gap-3">
                  {user ? (
                    <>
                      <Link
                        to={dashboardPath}
                        onClick={() => setOpen(false)}
                        className="rounded-full bg-[#DFFF00] px-6 py-3 text-xs font-extrabold uppercase text-[#172A36]"
                      >
                        Go to Dashboard
                      </Link>
                      <button
                        onClick={handleLogout}
                        className="rounded-full border border-white/40 px-6 py-3 text-xs font-bold uppercase text-white"
                      >
                        Logout
                      </button>
                    </>
                  ) : (
                    <>
                      <Link
                        to="/login"
                        onClick={() => setOpen(false)}
                        className="rounded-full border border-white/40 px-6 py-3 text-xs font-bold uppercase text-white"
                      >
                        Sign In
                      </Link>
                      <Link
                        to="/register"
                        onClick={() => setOpen(false)}
                        className="rounded-full bg-[#DFFF00] px-6 py-3 text-xs font-extrabold uppercase text-[#172A36]"
                      >
                        Get Started
                      </Link>
                    </>
                  )}
                </div>

                <div className="space-y-2 border-t border-white/25 pt-5 text-sm text-white/90">
                  <p className="flex items-center gap-2"><Mail className="h-4 w-4 text-[#DFFF00]" /> support@playora.app</p>
                  <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-[#DFFF00]" /> +91 80 4123 9900</p>
                  <p className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#DFFF00]" /> Bengaluru, India</p>
                </div>
              </div>
            </div>

            <div className="mx-auto flex w-full max-w-7xl justify-between text-xs text-white/75">
              <span>FIND YOUR GAME. BOOK YOUR SPACE.</span>
              <span>© {new Date().getFullYear()} PLAYORA</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
