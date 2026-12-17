import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Calendar,
  Heart,
  Bell,
  User as UserIcon,
  QrCode,
  XCircle,
  CheckCircle2,
  Users,
  Trophy,
  Award,
  Sparkles,
  Search,
  Split,
  LayoutGrid,
  Flag,
  LogOut,
  Database,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch } from '../../lib/api';
import { formatFirestoreDate } from '../../lib/firestoreUser';
import { Booking, Facility, MatchRequest, NotificationItem, Team } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useRealtime } from '../../context/RealtimeContext';
import FacilityCard from '../../components/FacilityCard';

type PlayerSection =
  | 'overview'
  | 'profile'
  | 'bookings'
  | 'teams'
  | 'players'
  | 'matches'
  | 'events'
  | 'achievements'
  | 'leaderboard'
  | 'shared'
  | 'notifications'
  | 'ai'
  | 'favourites';

export default function PlayerDashboard() {
  const { user, firestoreProfile, firebaseEnabled, saveUserProfile, logout } = useAuth();
  const navigate = useNavigate();
  const { addListener } = useRealtime();
  const [section, setSection] = useState<PlayerSection>('overview');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [sharedBookings, setSharedBookings] = useState<Booking[]>([]);
  const [favourites, setFavourites] = useState<Facility[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [invitations, setInvitations] = useState<any[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [players, setPlayers] = useState<any[]>([]);
  const [matches, setMatches] = useState<MatchRequest[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [achievements, setAchievements] = useState<any[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [aiResult, setAiResult] = useState<any>(null);
  const [qrBooking, setQrBooking] = useState<Booking | null>(null);
  const [msg, setMsg] = useState('');

  // Profile form synced dynamically with Firestore / backend user data
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [city, setCity] = useState(user?.player_profile?.city || '');
  const [skillLevel, setSkillLevel] = useState(user?.player_profile?.skill_level || 'Intermediate');
  const [bio, setBio] = useState(user?.player_profile?.bio || '');

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name || '');
    setPhone(user.phone || '');
    setCity(user.player_profile?.city || '');
    setSkillLevel(user.player_profile?.skill_level || 'Intermediate');
    setBio(user.player_profile?.bio || '');
  }, [user]);

  // Team event quick form
  const [teamEventForm, setTeamEventForm] = useState({
    team_id: 0,
    title: '',
    event_date: new Date().toISOString().split('T')[0],
    location: '',
  });
  const [playerCityFilter, setPlayerCityFilter] = useState('');

  const loadAll = () => {
    apiFetch<Booking[]>('/bookings/my').then(setBookings).catch(() => {});
    apiFetch<Booking[]>('/bookings/shared-with-me').then(setSharedBookings).catch(() => {});
    apiFetch<Facility[]>('/favourites').then(setFavourites).catch(() => {});
    apiFetch<NotificationItem[]>('/notifications').then(setNotifications).catch(() => {});
    apiFetch<Team[]>('/teams/my')
      .then((t) => {
        setMyTeams(t);
        if (t.length > 0 && teamEventForm.team_id === 0) {
          setTeamEventForm((f) => ({ ...f, team_id: t[0].id }));
        }
      })
      .catch(() => {});
    apiFetch('/players').then(setPlayers).catch(() => {});
    apiFetch<MatchRequest[]>('/matches').then(setMatches).catch(() => {});
    apiFetch('/events').then(setEvents).catch(() => {});
    apiFetch('/achievements/my').then(setAchievements).catch(() => {});
    apiFetch('/leaderboard').then(setLeaderboard).catch(() => {});
    apiFetch('/teams/invitations/my').then(setInvitations).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const off = addListener('*', (ev) => {
      if (
        [
          'booking.created',
          'booking.confirmed',
          'booking.cancelled',
          'payment.verified',
          'notification.created',
          'team.invitation',
          'match.created',
          'match.joined',
          'match.left',
        ].includes(ev.type)
      ) {
        loadAll();
      }
    });
    return off;
  }, [addListener]);

  const handleRespondInvite = async (invId: number, action: 'accept' | 'reject') => {
    try {
      await apiFetch(`/teams/invitations/${invId}/${action}`, { method: 'POST' });
      setMsg(`Invitation ${action}ed!`);
      loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleSendTeamInvite = async (e: React.FormEvent, teamId: number) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      await apiFetch(`/teams/${teamId}/invite`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail }),
      });
      setInviteEmail('');
      setMsg('Team invitation sent!');
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleCancel = async (id: number) => {
    if (!confirm('Cancel this booking?')) return;
    try {
      await apiFetch(`/bookings/${id}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by player from dashboard' }),
      });
      setMsg('Booking cancelled and refund status updated.');
      loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handlePayShare = async (bookingId: number, shareId: number) => {
    try {
      const order = await apiFetch('/payments/create-order', {
        method: 'POST',
        body: JSON.stringify({ booking_id: bookingId, share_id: shareId }),
      });
      await apiFetch('/payments/verify', {
        method: 'POST',
        body: JSON.stringify({
          booking_id: bookingId,
          order_id: order.order_id,
          payment_id: `pay_share_${Date.now()}`,
          signature: 'DEV_TEST_VERIFIED',
          share_id: shareId,
        }),
      });
      setMsg('Split payment share verified!');
      loadAll();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await saveUserProfile({ full_name: fullName, phone, city, skill_level: skillLevel, bio });
      setMsg(
        firebaseEnabled && firestoreProfile
          ? 'Profile saved to Cloud Firestore!'
          : 'Sports profile updated!'
      );
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleCreateTeamEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamEventForm.team_id) return;
    try {
      await apiFetch(`/teams/${teamEventForm.team_id}/events`, {
        method: 'POST',
        body: JSON.stringify({
          title: teamEventForm.title,
          event_date: teamEventForm.event_date,
          location: teamEventForm.location,
        }),
      });
      setTeamEventForm({ ...teamEventForm, title: '', location: '' });
      setMsg('Team event scheduled!');
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const runAIForPlayer = async () => {
    const res = await apiFetch('/ai/recommendations', {
      method: 'POST',
      body: JSON.stringify({
        location: user?.player_profile?.city || null,
        sport: user?.player_profile?.preferred_sports?.[0] || null,
      }),
    });
    setAiResult(res);
  };

  const navItems: { id: PlayerSection; label: string; icon: any }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'profile', label: 'My Sports Profile', icon: UserIcon },
    { id: 'bookings', label: 'My Bookings', icon: Calendar },
    { id: 'teams', label: 'My Teams', icon: Users },
    { id: 'players', label: 'Find Players', icon: Search },
    { id: 'matches', label: 'Match Requests', icon: Flag },
    { id: 'events', label: 'Tournaments & Events', icon: Trophy },
    { id: 'achievements', label: 'My Achievements', icon: Award },
    { id: 'leaderboard', label: 'Leaderboard', icon: Trophy },
    { id: 'shared', label: 'Shared Payments', icon: Split },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'ai', label: 'AI Recommendations', icon: Sparkles },
    { id: 'favourites', label: 'Saved Grounds', icon: Heart },
  ];

  const upcomingCount = bookings.filter((b) => ['confirmed', 'pending_approval', 'pending_payment'].includes(b.status)).length;
  const completedCount = bookings.filter((b) => b.status === 'completed').length;

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-12 pt-28 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            {user?.avatar_url ? (
              <img
                src={user.avatar_url}
                alt={user.full_name}
                className="h-16 w-16 shrink-0 rounded-full border-2 border-[#DFFF00] object-cover shadow-lg"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-2 border-[#DFFF00] bg-[#176B9B] font-display text-2xl font-bold text-white shadow-lg">
                {(user?.full_name || 'P').slice(0, 1).toUpperCase()}
              </div>
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-widest text-[#DFFF00]">PLAYER ECOSYSTEM</span>
                {firestoreProfile && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[10px] font-bold text-[#DFFF00] backdrop-blur-sm">
                    <Database className="h-3 w-3" /> Cloud Firestore Connected
                  </span>
                )}
              </div>
              <h1 className="mt-1 font-display text-3xl font-bold uppercase sm:text-4xl">Welcome, {user?.full_name}</h1>
              <p className="text-sm text-white/90">
                {user?.email} · {user?.player_profile?.city || 'India'} · {user?.player_profile?.skill_level || 'Player'} · {achievements.length} Badges Earned
                {firestoreProfile?.createdAt && ` · Joined ${formatFirestoreDate(firestoreProfile.createdAt)}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 self-start rounded-full border border-white/35 bg-white/10 px-5 py-2.5 text-xs font-bold uppercase tracking-wider text-white backdrop-blur-md transition hover:bg-rose-600 hover:border-rose-500 sm:self-center"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:px-8">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3">
          <div className="sticky top-24 space-y-1 rounded-3xl border border-slate-200 bg-white p-3 shadow-sm">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setSection(item.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs font-bold transition ${
                    active ? 'bg-[#23833D] text-white shadow-sm' : 'text-[#172A36] hover:bg-[#F3F9F5]'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? 'text-[#DFFF00]' : 'text-[#49A7D9]'}`} />
                  {item.label}
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Content Area */}
        <div className="lg:col-span-9">
          {msg && <p className="mb-5 rounded-2xl bg-[#23833D]/15 px-4 py-3 text-sm font-semibold text-[#23833D]">{msg}</p>}

          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <Calendar className="h-5 w-5 text-[#23833D]" />
                  <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{upcomingCount}</p>
                  <p className="text-xs text-slate-500">Upcoming Bookings</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <CheckCircle2 className="h-5 w-5 text-[#49A7D9]" />
                  <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{completedCount}</p>
                  <p className="text-xs text-slate-500">Completed Matches</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <Users className="h-5 w-5 text-[#23833D]" />
                  <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{myTeams.length}</p>
                  <p className="text-xs text-slate-500">Teams Joined</p>
                </div>
                <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <Award className="h-5 w-5 text-amber-500" />
                  <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{achievements.length}</p>
                  <p className="text-xs text-slate-500">Badges Earned</p>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold uppercase text-[#172A36]">Upcoming Games & Bookings</h2>
                  <Link to="/explore" className="rounded-full bg-[#DFFF00] px-4 py-1.5 text-xs font-extrabold text-[#172A36]">
                    + Book Ground
                  </Link>
                </div>
                {bookings.length === 0 ? (
                  <p className="mt-4 text-sm text-slate-500">No bookings yet. Explore grounds to reserve your first slot!</p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {bookings.slice(0, 4).map((b) => (
                      <div key={b.id} className="flex items-center justify-between rounded-2xl bg-[#F3F9F5] p-4">
                        <div>
                          <p className="font-bold text-[#172A36]">{b.facility_name}</p>
                          <p className="text-xs text-slate-500">
                            {b.booking_date} · {b.start_time}–{b.end_time} · {b.booking_reference}
                          </p>
                        </div>
                        <span className="rounded-full bg-[#23833D]/15 px-3 py-1 text-xs font-bold capitalize text-[#23833D]">
                          {b.status.replace('_', ' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">My Sports Profile</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="Phone" className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                <select value={skillLevel} onChange={(e) => setSkillLevel(e.target.value)} className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm">
                  <option value="Beginner">Beginner</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Competitive">Competitive</option>
                </select>
              </div>
              <textarea value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Playing experience & bio" rows={3} className="w-full rounded-2xl border border-slate-200 bg-[#F3F9F5] p-3.5 text-sm" />
              <button type="submit" className="rounded-full bg-[#DFFF00] px-7 py-3 text-xs font-extrabold uppercase text-[#172A36]">
                Save Sports Profile
              </button>
            </form>
          )}

          {section === 'bookings' && (
            <div className="space-y-4">
              {bookings.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">No bookings yet.</div>
              ) : (
                bookings.map((b) => (
                  <div key={b.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <span className="font-mono text-xs font-bold text-[#176B9B]">{b.booking_reference}</span>
                        <h3 className="mt-1 font-display text-lg font-bold text-[#172A36]">{b.facility_name}</h3>
                        <p className="text-xs text-slate-500">{b.sport_name} · {b.booking_date} ({b.start_time}–{b.end_time}) · ₹{b.total_amount}</p>
                      </div>
                      <div className="flex gap-2">
                        {b.qr_token && (
                          <button onClick={() => setQrBooking(b)} className="flex items-center gap-1 rounded-full bg-[#DFFF00] px-4 py-2 text-xs font-extrabold text-[#172A36]">
                            <QrCode className="h-4 w-4" /> QR Pass
                          </button>
                        )}
                        {['pending_payment', 'pending_approval', 'confirmed'].includes(b.status) && (
                          <button onClick={() => handleCancel(b.id)} className="flex items-center gap-1 rounded-full border border-rose-300 px-4 py-2 text-xs font-bold text-rose-600">
                            <XCircle className="h-4 w-4" /> Cancel
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'teams' && (
            <div className="space-y-6">
              {invitations.filter((i) => i.status === 'pending').length > 0 && (
                <div className="rounded-3xl border border-[#49A7D9]/40 bg-white p-5 shadow-sm">
                  <h3 className="font-display text-base font-bold uppercase text-[#172A36]">Pending Team Invitations</h3>
                  <div className="mt-3 space-y-2">
                    {invitations
                      .filter((i) => i.status === 'pending')
                      .map((inv) => (
                        <div key={inv.id} className="flex items-center justify-between rounded-2xl bg-[#F3F9F5] p-3 text-xs">
                          <div>
                            <p className="font-bold text-[#172A36]">{inv.team_name} ({inv.sport_name})</p>
                            <p className="text-slate-500">Invited by {inv.inviter_name}</p>
                          </div>
                          <div className="flex gap-2">
                            <button onClick={() => handleRespondInvite(inv.id, 'accept')} className="rounded-full bg-[#23833D] px-3.5 py-1.5 font-bold text-white">Accept</button>
                            <button onClick={() => handleRespondInvite(inv.id, 'reject')} className="rounded-full border border-rose-300 px-3.5 py-1.5 font-bold text-rose-600">Reject</button>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                {myTeams.map((t) => (
                  <div key={t.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="rounded-full bg-[#49A7D9]/15 px-3 py-1 text-xs font-bold text-[#176B9B]">{t.sport_name}</span>
                      <span className="font-mono text-xs font-bold text-[#23833D]">{t.invite_code}</span>
                    </div>
                    <h3 className="mt-2 font-display text-lg font-bold text-[#172A36]">{t.name}</h3>
                    <p className="text-xs text-slate-500">{t.city} · {t.member_count}/{t.max_members} Members</p>
                    <form onSubmit={(e) => handleSendTeamInvite(e, t.id)} className="mt-3 flex gap-2">
                      <input
                        type="email"
                        value={inviteEmail}
                        onChange={(e) => setInviteEmail(e.target.value)}
                        placeholder="Invite friend by email..."
                        className="flex-1 rounded-full border border-slate-200 bg-[#F3F9F5] px-3 py-1.5 text-xs"
                      />
                      <button type="submit" className="rounded-full bg-[#DFFF00] px-3 py-1.5 text-[11px] font-bold text-[#172A36]">Invite</button>
                    </form>
                  </div>
                ))}
              </div>
              {myTeams.length > 0 && (
                <form onSubmit={handleCreateTeamEvent} className="grid gap-3 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2">
                  <h3 className="font-display text-base font-bold uppercase text-[#172A36] sm:col-span-2">Schedule Team Event</h3>
                  <select value={teamEventForm.team_id} onChange={(e) => setTeamEventForm({ ...teamEventForm, team_id: Number(e.target.value) })} className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm">
                    {myTeams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                  <input required placeholder="Event Title" value={teamEventForm.title} onChange={(e) => setTeamEventForm({ ...teamEventForm, title: e.target.value })} className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                  <input type="date" value={teamEventForm.event_date} onChange={(e) => setTeamEventForm({ ...teamEventForm, event_date: e.target.value })} className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                  <input required placeholder="Location" value={teamEventForm.location} onChange={(e) => setTeamEventForm({ ...teamEventForm, location: e.target.value })} className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm" />
                  <button type="submit" className="rounded-full bg-[#DFFF00] py-2.5 text-xs font-extrabold uppercase text-[#172A36] sm:col-span-2">Create Team Event</button>
                </form>
              )}
            </div>
          )}

          {section === 'players' && (
            <div className="space-y-4">
              <input value={playerCityFilter} onChange={(e) => setPlayerCityFilter(e.target.value)} placeholder="Search players by city..." className="w-full rounded-full border border-slate-200 bg-white px-4 py-2.5 text-sm" />
              <div className="grid gap-4 sm:grid-cols-2">
                {players
                  .filter((p) => !playerCityFilter || (p.city || '').toLowerCase().includes(playerCityFilter.toLowerCase()))
                  .map((p) => (
                    <div key={p.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                      <h3 className="font-display text-base font-bold text-[#172A36]">{p.full_name}</h3>
                      <p className="text-xs text-slate-500">{p.city} · {p.skill_level}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {(p.preferred_sports || []).map((s: string) => (
                          <span key={s} className="rounded-full bg-[#F3F9F5] px-2.5 py-0.5 text-[11px] font-bold text-[#23833D]">{s}</span>
                        ))}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {section === 'matches' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {matches.map((m) => (
                <div key={m.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="rounded-full bg-[#49A7D9]/15 px-3 py-1 text-xs font-bold text-[#176B9B]">{m.sport_name}</span>
                  <h3 className="mt-2 font-display text-base font-bold text-[#172A36]">{m.title}</h3>
                  <p className="text-xs text-slate-500">{m.location} · {m.match_date} {m.match_time}</p>
                  <p className="mt-2 text-xs font-bold text-[#23833D]">{m.joined_count}/{m.required_players} Players</p>
                </div>
              ))}
            </div>
          )}

          {section === 'events' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {events.map((ev) => (
                <div key={ev.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <span className="rounded-full bg-[#23833D]/15 px-3 py-1 text-xs font-bold text-[#23833D]">{ev.sport_name}</span>
                  <h3 className="mt-2 font-display text-lg font-bold text-[#172A36]">{ev.title}</h3>
                  <p className="text-xs text-slate-500">{ev.location} · {ev.event_date}</p>
                  <button
                    onClick={() => apiFetch(`/events/${ev.id}/register`, { method: 'POST', body: JSON.stringify({}) }).then(() => { setMsg('Registered!'); loadAll(); }).catch((e) => setMsg(e.message))}
                    className="mt-4 rounded-full bg-[#DFFF00] px-4 py-1.5 text-xs font-extrabold text-[#172A36]"
                  >
                    Register
                  </button>
                </div>
              ))}
            </div>
          )}

          {section === 'achievements' && (
            <div className="grid gap-4 sm:grid-cols-2">
              {achievements.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-sm text-slate-500 sm:col-span-2">
                  Complete a booking, join a team, or enter an event to unlock your first achievement badge!
                </div>
              ) : (
                achievements.map((a) => (
                  <div key={a.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <Award className="h-6 w-6 text-[#23833D]" />
                    <h3 className="mt-2 font-display text-base font-bold text-[#172A36]">{a.title}</h3>
                    <p className="text-xs text-slate-500">{a.description}</p>
                    <span className="mt-2 inline-block rounded-full bg-[#DFFF00] px-3 py-0.5 text-xs font-extrabold text-[#172A36]">+{a.points} pts</span>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'leaderboard' && (
            <div className="space-y-2.5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Community Leaderboard</h2>
              {leaderboard.map((row) => (
                <div key={row.user_id} className="flex items-center justify-between rounded-2xl bg-[#F3F9F5] px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#176B9B] text-xs font-bold text-white">#{row.rank}</span>
                    <div>
                      <p className="font-bold text-[#172A36]">{row.full_name}</p>
                      <p className="text-[11px] text-slate-500">{row.city} · {row.badges_count} badges</p>
                    </div>
                  </div>
                  <span className="rounded-full bg-[#DFFF00] px-3 py-1 text-xs font-extrabold text-[#172A36]">{row.points} pts</span>
                </div>
              ))}
            </div>
          )}

          {section === 'shared' && (
            <div className="space-y-4">
              {sharedBookings.length === 0 ? (
                <div className="rounded-3xl border border-slate-200 bg-white p-8 text-sm text-slate-500">No shared split-payment bookings yet.</div>
              ) : (
                sharedBookings.map((b) => (
                  <div key={b.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h3 className="font-display text-base font-bold text-[#172A36]">{b.facility_name} ({b.booking_reference})</h3>
                    <p className="text-xs text-slate-500">Total: ₹{b.total_amount} · Status: {b.payment_status}</p>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {b.split_shares.map((s) => (
                        <div key={s.id} className="flex items-center justify-between rounded-2xl bg-[#F3F9F5] p-3 text-xs">
                          <div>
                            <p className="font-bold text-[#172A36]">{s.participant_name}</p>
                            <p className="text-slate-500">₹{s.amount_due} · {s.status}</p>
                          </div>
                          {s.status === 'pending' && (
                            <button onClick={() => handlePayShare(b.id, s.id)} className="rounded-full bg-[#DFFF00] px-3 py-1 text-[11px] font-bold text-[#172A36]">
                              Pay Share
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {section === 'notifications' && (
            <div className="space-y-2.5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">Notifications</h2>
                <button onClick={() => apiFetch('/notifications/read-all', { method: 'POST' }).then(loadAll)} className="text-xs font-bold text-[#176B9B]">Mark all read</button>
              </div>
              {notifications.map((n) => (
                <div key={n.id} className={`rounded-2xl p-3.5 text-xs ${n.is_read ? 'bg-slate-50 text-slate-500' : 'border border-[#49A7D9]/40 bg-[#F3F9F5] text-[#172A36]'}`}>
                  <p className="font-bold">{n.title}</p>
                  <p className="mt-0.5">{n.message}</p>
                </div>
              ))}
            </div>
          )}

          {section === 'ai' && (
            <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold uppercase text-[#172A36]">AI Ground Recommendations</h2>
                <button onClick={runAIForPlayer} className="rounded-full bg-[#DFFF00] px-5 py-2 text-xs font-extrabold uppercase text-[#172A36]">
                  Refresh Picks
                </button>
              </div>
              {aiResult ? (
                <div className="space-y-3">
                  <p className="text-sm text-[#172A36]">{aiResult.summary}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {aiResult.recommendations?.map((r: any) => (
                      <Link key={r.facility.id} to={`/facilities/${r.facility.id}`} className="rounded-2xl bg-[#F3F9F5] p-4 hover:border-[#23833D]">
                        <p className="font-bold text-[#172A36]">{r.facility.name}</p>
                        <p className="text-xs text-slate-500">{r.facility.city} · ₹{r.facility.base_price_per_hour}/hr</p>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">Click Refresh Picks to get personalized database-verified ground recommendations.</p>
              )}
            </div>
          )}

          {section === 'favourites' && (
            <div className="grid gap-6 sm:grid-cols-2">
              {favourites.map((f) => (
                <FacilityCard
                  key={f.id}
                  facility={f}
                  onToggleFavourite={async (fid) => {
                    await apiFetch(`/favourites/${fid}`, { method: 'DELETE' });
                    setFavourites((prev) => prev.filter((x) => x.id !== fid));
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {qrBooking && qrBooking.qr_token && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-2xl">
            <h3 className="font-display text-xl font-bold uppercase text-[#172A36]">Entry QR Pass</h3>
            <p className="mt-1 text-xs text-slate-500">{qrBooking.facility_name}</p>
            <p className="text-xs font-bold text-[#23833D]">{qrBooking.booking_date} · {qrBooking.start_time}–{qrBooking.end_time}</p>
            <div className="my-5 inline-block rounded-2xl border border-slate-200 bg-white p-4">
              <QRCodeSVG value={qrBooking.qr_token} size={180} />
            </div>
            <p className="font-mono text-xs text-slate-500">{qrBooking.booking_reference}</p>
            <button onClick={() => setQrBooking(null)} className="mt-5 w-full rounded-full bg-[#172A36] py-3 text-xs font-bold uppercase text-white">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
