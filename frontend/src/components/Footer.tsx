import { Link } from 'react-router-dom';
import { Mail, Phone, MapPin } from 'lucide-react';

export default function Footer() {
  return (
    <footer className="bg-[#06130D] py-14 text-slate-300">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#DFFF00] text-[#172A36]">
              <svg viewBox="0 0 24 24" className="h-5 w-5 fill-none stroke-current" strokeWidth="2.4">
                <circle cx="12" cy="12" r="9" />
                <path d="M5.5 8.5c3 1.5 10 1.5 13 0M5.5 15.5c3-1.5 10-1.5 13 0M12 3v18" />
              </svg>
            </div>
            <span className="font-display text-xl font-bold text-white">
              PLAY<span className="text-[#DFFF00]">ORA</span>
            </span>
          </div>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            Find your game. Book your space. A next-generation community sports ground & facility booking ecosystem.
          </p>
        </div>

        <div>
          <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#8BCF65]">Explore</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link to="/explore" className="hover:text-[#DFFF00]">Explore Facilities</Link></li>
            <li><Link to="/explore?sport=football" className="hover:text-[#DFFF00]">Football Turfs</Link></li>
            <li><Link to="/explore?sport=cricket" className="hover:text-[#DFFF00]">Cricket Grounds</Link></li>
            <li><Link to="/explore?sport=badminton" className="hover:text-[#DFFF00]">Badminton & Tennis</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#8BCF65]">Ecosystem</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li><Link to="/community" className="hover:text-[#DFFF00]">Community Matchmaking</Link></li>
            <li><Link to="/dashboard/player" className="hover:text-[#DFFF00]">Player Dashboard</Link></li>
            <li><Link to="/dashboard/owner" className="hover:text-[#DFFF00]">Ground Owner Portal</Link></li>
            <li><Link to="/dashboard/admin" className="hover:text-[#DFFF00]">Admin Console</Link></li>
          </ul>
        </div>

        <div>
          <h4 className="font-display text-xs font-bold uppercase tracking-widest text-[#8BCF65]">Contact</h4>
          <ul className="mt-4 space-y-2.5 text-sm">
            <li className="flex items-center gap-2"><Mail className="h-4 w-4 text-[#DFFF00]" /> support@playora.app</li>
            <li className="flex items-center gap-2"><Phone className="h-4 w-4 text-[#DFFF00]" /> +91 80 4123 9900</li>
            <li className="flex items-center gap-2"><MapPin className="h-4 w-4 text-[#DFFF00]" /> Bengaluru, India</li>
          </ul>
          <div className="mt-4 flex gap-3 text-xs text-slate-400">
            <Link to="/explore" className="hover:text-white">Terms</Link>
            <span>·</span>
            <Link to="/explore" className="hover:text-white">Privacy</Link>
          </div>
        </div>
      </div>
      <div className="mx-auto mt-10 max-w-7xl border-t border-white/10 px-4 pt-6 text-center text-xs text-slate-400 sm:px-6 lg:px-8">
        © {new Date().getFullYear()} PLAYORA Sports Tech. All rights reserved.
      </div>
    </footer>
  );
}
