import { useEffect, useState } from 'react';
import { Users, Calendar, MapPin, Plus, ShieldCheck, Trophy, Award, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { MatchRequest, SportCategory, Team } from '../types';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';

export default function CommunityPage() {
  const { user } = useAuth();
  const { addListener } = useRealtime();
  const [matches, setMatches] = useState<MatchRequest[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [sports, setSports] = useState<SportCategory[]>([]);
  const [tab, setTab] = useState<'matches' | 'teams' | 'events' | 'leaderboard'>('matches');
  const [msg, setMsg] = useState('');
  const [playerCity, setPlayerCity] = useState('');

  const [showNewMatch, setShowNewMatch] = useState(false);
  const [matchForm, setMatchForm] = useState({
    title: '',
    sport_id: 1,
    location: '',
    match_date: new Date().toISOString().split('T')[0],
    match_time: '19:00',
    required_players: 10,
    skill_level: 'Intermediate',
    notes: '',
  });

  const [showNewTeam, setShowNewTeam] = useState(false);
  const [teamForm, setTeamForm] = useState({ name: '', sport_id: 1, city: '', description: '', max_members: 12 });
  const [inviteCode, setInviteCode] = useState('');

  const [showNewEvent, setShowNewEvent] = useState(false);
  const [eventForm, setEventForm] = useState({
    title: '',
    sport_id: 1,
    location: '',
    event_date: new Date().toISOString().split('T')[0],
    start_time: '09:00',
    max_teams: 12,
    entry_fee: 500,
    description: '',
  });

  const loadData = () => {
    apiFetch<MatchRequest[]>('/matches').then(setMatches).catch(() => {});
    apiFetch<Team[]>('/teams').then(setTeams).catch(() => {});
    apiFetch('/events').then(setEvents).catch(() => {});
    apiFetch('/players').then(setPlayers).catch(() => {});
    apiFetch('/leaderboard').then(setLeaderboard).catch(() => {});
    apiFetch<SportCategory[]>('/sports')
      .then((sp) => {
        setSports(sp);
        if (sp.length > 0) {
          setMatchForm((f) => ({ ...f, sport_id: sp[0].id }));
          setTeamForm((f) => ({ ...f, sport_id: sp[0].id }));
          setEventForm((f) => ({ ...f, sport_id: sp[0].id }));
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const off1 = addListener('match.created', () => loadData());
    const off2 = addListener('match.joined', () => loadData());
    const off3 = addListener('match.left', () => loadData());
    const off4 = addListener('team.invitation', () => loadData());
    return () => {
      off1();
      off2();
      off3();
      off4();
    };
  }, [addListener]);

  const handleLeaveMatch = async (matchId: number) => {
    setMsg('');
    try {
      await apiFetch(`/matches/${matchId}/leave`, { method: 'POST' });
      setMsg('You left the match.');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleJoinMatch = async (matchId: number) => {
    setMsg('');
    try {
      await apiFetch(`/matches/${matchId}/join`, { method: 'POST' });
      setMsg('Successfully joined the match!');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleCreateMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/matches', { method: 'POST', body: JSON.stringify(matchForm) });
      setShowNewMatch(false);
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/teams', { method: 'POST', body: JSON.stringify(teamForm) });
      setShowNewTeam(false);
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleJoinTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/teams/join', { method: 'POST', body: JSON.stringify({ invite_code: inviteCode }) });
      setInviteCode('');
      setMsg('Joined team!');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/events', {
        method: 'POST',
        body: JSON.stringify({ ...eventForm, start_time: `${eventForm.start_time}:00` }),
      });
      setShowNewEvent(false);
      setMsg('Community event published!');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleRegisterEvent = async (eventId: number) => {
    setMsg('');
    try {
      await apiFetch(`/events/${eventId}/register`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      setMsg('Registered for community event!');
      loadData();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const filteredPlayers = players.filter(
    (p) => !playerCity.trim() || (p.city || '').toLowerCase().includes(playerCity.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-14 pt-28 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-end sm:px-6 lg:px-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-widest text-[#DFFF00]">COMMUNITY ECOSYSTEM</span>
            <h1 className="mt-2 font-display text-4xl font-bold uppercase sm:text-5xl">
              Matches, Teams & Events
            </h1>
            <p className="mt-1 text-sm text-white/90">
              Find nearby players, build squads, enter local tournaments & climb the leaderboard
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'matches', label: `Matches (${matches.length})` },
              { id: 'teams', label: `Teams (${teams.length})` },
              { id: 'events', label: `Events (${events.length})` },
              { id: 'leaderboard', label: 'Players & Leaderboard' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider ${
                  tab === t.id ? 'bg-[#DFFF00] text-[#172A36]' : 'border border-white/40 bg-white/15 text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        {msg && <p className="mb-4 rounded-2xl bg-[#23833D]/15 px-4 py-3 text-sm font-semibold text-[#23833D]">{msg}</p>}

        {tab === 'matches' && (
          <div>
            {user && (
              <div className="mb-6 flex justify-end">
                <button
                  onClick={() => setShowNewMatch(!showNewMatch)}
                  className="flex items-center gap-2 rounded-full bg-[#23833D] px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white shadow-sm"
                >
                  <Plus className="h-4 w-4" /> Organize Match
                </button>
              </div>
            )}

            {showNewMatch && (
              <form onSubmit={handleCreateMatch} className="mb-8 grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:grid-cols-2">
                <input
                  required
                  placeholder="Match Title (e.g. 5v5 Evening Turf)"
                  value={matchForm.title}
                  onChange={(e) => setMatchForm({ ...matchForm, title: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <select
                  value={matchForm.sport_id}
                  onChange={(e) => setMatchForm({ ...matchForm, sport_id: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                >
                  {sports.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Location / Ground"
                  value={matchForm.location}
                  onChange={(e) => setMatchForm({ ...matchForm, location: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={matchForm.match_date}
                    onChange={(e) => setMatchForm({ ...matchForm, match_date: e.target.value })}
                    className="w-1/2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                  />
                  <input
                    type="time"
                    value={matchForm.match_time}
                    onChange={(e) => setMatchForm({ ...matchForm, match_time: e.target.value })}
                    className="w-1/2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                  />
                </div>
                <input
                  type="number"
                  min={2}
                  max={30}
                  value={matchForm.required_players}
                  onChange={(e) => setMatchForm({ ...matchForm, required_players: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <button type="submit" className="rounded-full bg-[#DFFF00] py-2.5 text-xs font-extrabold uppercase text-[#172A36]">
                  Publish Match Request
                </button>
              </form>
            )}

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {matches.map((m) => (
                <div key={m.id} className="flex flex-col rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-[#49A7D9]/15 px-3 py-1 text-xs font-bold text-[#176B9B]">{m.sport_name}</span>
                    <span className="text-xs font-bold uppercase text-[#23833D]">{m.status}</span>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-[#172A36]">{m.title}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <MapPin className="h-3.5 w-3.5 text-[#49A7D9]" /> {m.location}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
                    <Calendar className="h-3.5 w-3.5 text-[#23833D]" /> {m.match_date} at {m.match_time}
                  </p>
                  <p className="mt-2 text-xs text-slate-600">
                    Organizer: <strong>{m.organizer_name}</strong> · Level: {m.skill_level}
                  </p>
                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#172A36]">
                      <Users className="h-4 w-4 text-[#23833D]" /> {m.joined_count} / {m.required_players} Players
                    </span>
                    {user && m.participants.some((p) => p.user_id === user.id) && m.organizer_id !== user.id ? (
                      <button
                        onClick={() => handleLeaveMatch(m.id)}
                        className="rounded-full border border-rose-300 px-4 py-1.5 text-xs font-bold text-rose-600"
                      >
                        Leave Match
                      </button>
                    ) : (
                      user &&
                      m.status === 'open' && (
                        <button
                          onClick={() => handleJoinMatch(m.id)}
                          className="rounded-full bg-[#DFFF00] px-4 py-1.5 text-xs font-extrabold text-[#172A36]"
                        >
                          Join Match
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'teams' && (
          <div className="space-y-6">
            {user && (
              <div className="flex flex-wrap items-center justify-between gap-4">
                <form onSubmit={handleJoinTeam} className="flex gap-2">
                  <input
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Enter Team Invite Code"
                    className="rounded-full border border-slate-200 bg-white px-4 py-2 text-sm text-[#172A36]"
                  />
                  <button type="submit" className="rounded-full border border-[#23833D] bg-white px-5 py-2 text-xs font-bold text-[#23833D]">
                    Join by Code
                  </button>
                </form>
                <button
                  onClick={() => setShowNewTeam(!showNewTeam)}
                  className="flex items-center gap-2 rounded-full bg-[#23833D] px-5 py-2.5 text-xs font-bold uppercase text-white"
                >
                  <Plus className="h-4 w-4" /> Create Team
                </button>
              </div>
            )}

            {showNewTeam && (
              <form onSubmit={handleCreateTeam} className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:grid-cols-2">
                <input
                  required
                  placeholder="Team Name"
                  value={teamForm.name}
                  onChange={(e) => setTeamForm({ ...teamForm, name: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <select
                  value={teamForm.sport_id}
                  onChange={(e) => setTeamForm({ ...teamForm, sport_id: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                >
                  {sports.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="City"
                  value={teamForm.city}
                  onChange={(e) => setTeamForm({ ...teamForm, city: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <button type="submit" className="rounded-full bg-[#DFFF00] py-2.5 text-xs font-extrabold uppercase text-[#172A36]">
                  Save Team
                </button>
              </form>
            )}

            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {teams.map((t) => (
                <div key={t.id} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-[#49A7D9]/15 px-3 py-1 text-xs font-bold text-[#176B9B]">{t.sport_name}</span>
                    <span className="rounded-full bg-[#F3F9F5] px-3 py-1 font-mono text-xs font-bold text-[#172A36]">{t.invite_code}</span>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold text-[#172A36]">{t.name}</h3>
                  <p className="text-xs text-slate-500">{t.city} · Captain: {t.captain_name}</p>
                  {t.description && <p className="mt-2 text-xs text-slate-600">{t.description}</p>}
                  <div className="mt-4 flex items-center gap-2 text-xs font-bold text-[#23833D]">
                    <ShieldCheck className="h-4 w-4" /> {t.member_count} / {t.max_members} Members
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'events' && (
          <div className="space-y-6">
            {user && (
              <div className="flex justify-end">
                <button
                  onClick={() => setShowNewEvent(!showNewEvent)}
                  className="flex items-center gap-2 rounded-full bg-[#23833D] px-5 py-2.5 text-xs font-bold uppercase text-white"
                >
                  <Plus className="h-4 w-4" /> Create Tournament / Event
                </button>
              </div>
            )}

            {showNewEvent && (
              <form onSubmit={handleCreateEvent} className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-md sm:grid-cols-2">
                <input
                  required
                  placeholder="Event / Tournament Title"
                  value={eventForm.title}
                  onChange={(e) => setEventForm({ ...eventForm, title: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <select
                  value={eventForm.sport_id}
                  onChange={(e) => setEventForm({ ...eventForm, sport_id: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                >
                  {sports.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Location / Venue"
                  value={eventForm.location}
                  onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <div className="flex gap-2">
                  <input
                    type="date"
                    value={eventForm.event_date}
                    onChange={(e) => setEventForm({ ...eventForm, event_date: e.target.value })}
                    className="w-1/2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                  />
                  <input
                    type="time"
                    value={eventForm.start_time}
                    onChange={(e) => setEventForm({ ...eventForm, start_time: e.target.value })}
                    className="w-1/2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                  />
                </div>
                <input
                  type="number"
                  min={0}
                  placeholder="Entry Fee (INR)"
                  value={eventForm.entry_fee}
                  onChange={(e) => setEventForm({ ...eventForm, entry_fee: Number(e.target.value) })}
                  className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
                />
                <button type="submit" className="rounded-full bg-[#DFFF00] py-2.5 text-xs font-extrabold uppercase text-[#172A36]">
                  Publish Event
                </button>
              </form>
            )}

            <div className="grid gap-6 md:grid-cols-2">
              {events.map((ev) => (
                <div key={ev.id} className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                  <div className="flex items-center justify-between">
                    <span className="rounded-full bg-[#49A7D9]/15 px-3 py-1 text-xs font-bold text-[#176B9B]">{ev.sport_name}</span>
                    <span className="rounded-full bg-[#23833D]/15 px-3 py-1 text-xs font-bold uppercase text-[#23833D]">{ev.status}</span>
                  </div>
                  <h3 className="mt-3 font-display text-xl font-bold text-[#172A36]">{ev.title}</h3>
                  <p className="mt-1 text-xs text-slate-500">{ev.location} · {ev.event_date} at {ev.start_time}</p>
                  {ev.description && <p className="mt-2 text-sm text-slate-600">{ev.description}</p>}
                  {ev.results_summary && (
                    <p className="mt-3 rounded-2xl bg-[#F3F9F5] p-3 text-xs font-semibold text-[#23833D]">
                      Results: {ev.results_summary}
                    </p>
                  )}
                  <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                    <span className="text-xs font-bold text-[#172A36]">
                      {ev.registered_count} / {ev.max_teams} Registered · {ev.entry_fee > 0 ? `₹${ev.entry_fee}` : 'Free'}
                    </span>
                    {user && ev.status === 'upcoming' && (
                      <button
                        onClick={() => handleRegisterEvent(ev.id)}
                        className="rounded-full bg-[#DFFF00] px-4 py-1.5 text-xs font-extrabold text-[#172A36]"
                      >
                        Register
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'leaderboard' && (
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-7">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase text-[#172A36]">
                <Trophy className="h-5 w-5 text-[#23833D]" /> Sports Leaderboard
              </h2>
              <p className="mt-1 text-xs text-slate-500">Calculated strictly from verified bookings, matches, events, and badges.</p>
              <div className="mt-4 space-y-2.5">
                {leaderboard.map((row) => (
                  <div key={row.user_id} className="flex items-center justify-between rounded-2xl bg-[#F3F9F5] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#176B9B] text-xs font-bold text-white">
                        #{row.rank}
                      </span>
                      <div>
                        <p className="font-display text-sm font-bold text-[#172A36]">{row.full_name}</p>
                        <p className="text-[11px] text-slate-500">
                          {row.city} · {row.bookings_count} bookings · {row.matches_count} matches · {row.badges_count} badges
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-[#DFFF00] px-3 py-1 text-xs font-extrabold text-[#172A36]">
                      {row.points} pts
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm lg:col-span-5">
              <h2 className="flex items-center gap-2 font-display text-xl font-bold uppercase text-[#172A36]">
                <Award className="h-5 w-5 text-[#49A7D9]" /> Find Players Nearby
              </h2>
              <div className="mt-3 flex items-center gap-2 rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2">
                <Search className="h-4 w-4 text-[#49A7D9]" />
                <input
                  value={playerCity}
                  onChange={(e) => setPlayerCity(e.target.value)}
                  placeholder="Filter by city..."
                  className="w-full bg-transparent text-xs text-[#172A36] focus:outline-none"
                />
              </div>
              <div className="mt-4 space-y-2.5">
                {filteredPlayers.map((p) => (
                  <div key={p.id} className="rounded-2xl bg-[#F3F9F5] p-3.5">
                    <div className="flex items-center justify-between">
                      <p className="font-display text-sm font-bold text-[#172A36]">{p.full_name}</p>
                      <span className="text-[11px] font-bold text-[#23833D]">{p.skill_level}</span>
                    </div>
                    <p className="text-xs text-slate-500">{p.city}</p>
                    {p.preferred_sports?.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {p.preferred_sports.map((sp: string) => (
                          <span key={sp} className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-bold text-[#176B9B]">
                            {sp}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
