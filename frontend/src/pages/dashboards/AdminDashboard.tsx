import { useEffect, useState } from 'react';
import { Shield, Users, Building2, IndianRupee, AlertTriangle, CheckCircle, XCircle, Image as ImageIcon } from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { Facility, User } from '../../types';
import { useRealtime } from '../../context/RealtimeContext';
import SmartImage from '../../components/SmartImage';

export default function AdminDashboard() {
  const { addListener, status: wsStatus } = useRealtime();
  const [tab, setTab] = useState<'overview' | 'facilities' | 'users' | 'complaints' | 'media' | 'logs'>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [complaints, setComplaints] = useState<any[]>([]);
  const [mediaList, setMediaList] = useState<any[]>([]);
  const [logs, setLogs] = useState<any[]>([]);
  const [msg, setMsg] = useState('');
  const [mediaForm, setMediaForm] = useState({
    section_key: 'hero_landscape',
    title: 'Hero Sky & Turf Landscape',
    image_url: '',
    alt_text: '',
    is_active: true,
  });

  const loadAll = () => {
    apiFetch('/admin/overview').then(setOverview).catch(() => {});
    apiFetch<Facility[]>('/admin/facilities').then(setFacilities).catch(() => {});
    apiFetch<User[]>('/admin/users').then(setUsers).catch(() => {});
    apiFetch('/admin/complaints').then(setComplaints).catch(() => {});
    apiFetch('/admin/media').then(setMediaList).catch(() => {});
    apiFetch('/admin/logs').then(setLogs).catch(() => {});
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    const off = addListener('*', (ev) => {
      if (['booking.created', 'booking.confirmed', 'booking.cancelled', 'payment.verified', 'match.created'].includes(ev.type)) {
        loadAll();
      }
    });
    return off;
  }, [addListener]);

  const handleVerifyFacility = async (id: number, status: 'approved' | 'rejected') => {
    const reason = status === 'rejected' ? prompt('Rejection reason:') || 'Did not meet verification criteria' : null;
    await apiFetch(`/admin/facilities/${id}/verify`, {
      method: 'POST',
      body: JSON.stringify({ status, rejection_reason: reason }),
    });
    setMsg(`Facility ${status}.`);
    loadAll();
  };

  const handleToggleSuspend = async (u: User) => {
    await apiFetch(`/admin/users/${u.id}/suspend`, {
      method: 'POST',
      body: JSON.stringify({ is_suspended: !u.is_suspended, reason: 'Admin moderation' }),
    });
    setMsg(`User ${u.email} ${!u.is_suspended ? 'suspended' : 'reactivated'}.`);
    loadAll();
  };

  const handleResolveComplaint = async (id: number) => {
    const res = prompt('Enter resolution note:') || 'Resolved by administration';
    await apiFetch(`/admin/complaints/${id}/resolve`, {
      method: 'POST',
      body: JSON.stringify({ status: 'resolved', admin_resolution: res }),
    });
    loadAll();
  };

  return (
    <div className="min-h-screen bg-[#F3F9F5]">
      <section className="bg-gradient-to-b from-[#071A12] via-[#0F3523] to-[#164A31] pb-12 pt-28 text-white">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-4 px-4 sm:flex-row sm:items-end sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-widest text-[#DFFF00]">PLATFORM OPERATIONS</span>
              {wsStatus === 'connected' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold text-[#DFFF00]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#DFFF00]" /> LIVE ANALYTICS
                </span>
              )}
            </div>
            <h1 className="mt-1 flex items-center gap-2 font-display text-3xl font-bold uppercase sm:text-4xl">
              <Shield className="h-7 w-7 text-[#DFFF00]" /> Admin Console
            </h1>
            <p className="text-sm text-white/85">Protected by backend role authorization</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'overview', label: 'Overview' },
              { id: 'facilities', label: `Facilities (${facilities.length})` },
              { id: 'users', label: `Users (${users.length})` },
              { id: 'complaints', label: `Complaints (${complaints.length})` },
              { id: 'media', label: `Media (${mediaList.length})` },
              { id: 'logs', label: 'Audit Logs' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id as any)}
                className={`rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                  tab === t.id ? 'bg-[#DFFF00] text-[#172A36]' : 'border border-white/30 bg-white/10 text-white'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {msg && <p className="mb-5 rounded-2xl bg-[#23833D]/15 px-4 py-3 text-sm font-semibold text-[#23833D]">{msg}</p>}

        {tab === 'overview' && overview && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <Users className="h-5 w-5 text-[#49A7D9]" />
              <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{overview.total_users}</p>
              <p className="text-xs text-slate-500">Total Users ({overview.total_owners} Owners)</p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <Building2 className="h-5 w-5 text-[#23833D]" />
              <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{overview.total_facilities}</p>
              <p className="text-xs text-slate-500">Facilities ({overview.pending_facilities} Pending)</p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <IndianRupee className="h-5 w-5 text-[#23833D]" />
              <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">₹{overview.total_revenue}</p>
              <p className="text-xs text-slate-500">{overview.total_bookings} Total Bookings</p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <AlertTriangle className="h-5 w-5 text-amber-500" />
              <p className="mt-3 font-display text-3xl font-bold text-[#172A36]">{overview.open_complaints}</p>
              <p className="text-xs text-slate-500">Open Disputes</p>
            </div>
          </div>
        )}

        {tab === 'facilities' && (
          <div className="space-y-3">
            {facilities.map((f) => (
              <div key={f.id} className="flex flex-col justify-between gap-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
                <div>
                  <h3 className="font-display text-base font-bold text-[#172A36]">{f.name}</h3>
                  <p className="text-xs text-slate-500">
                    {f.city} · Owner: {f.owner_name} · Status:{' '}
                    <strong className="uppercase text-[#23833D]">{f.verification_status}</strong>
                  </p>
                </div>
                <div className="flex gap-2">
                  {f.verification_status !== 'approved' && (
                    <button
                      onClick={() => handleVerifyFacility(f.id, 'approved')}
                      className="flex items-center gap-1 rounded-full bg-[#23833D] px-4 py-1.5 text-xs font-bold text-white"
                    >
                      <CheckCircle className="h-3.5 w-3.5" /> Approve
                    </button>
                  )}
                  {f.verification_status !== 'rejected' && (
                    <button
                      onClick={() => handleVerifyFacility(f.id, 'rejected')}
                      className="flex items-center gap-1 rounded-full border border-rose-300 px-4 py-1.5 text-xs font-bold text-rose-600"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'users' && (
          <div className="overflow-x-auto rounded-3xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-[#F3F9F5] text-slate-500">
                <tr>
                  <th className="p-4">Name</th>
                  <th className="p-4">Email</th>
                  <th className="p-4">Role</th>
                  <th className="p-4">Status</th>
                  <th className="p-4">Action</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-b border-slate-100 text-[#172A36]">
                    <td className="p-4 font-bold">{u.full_name}</td>
                    <td className="p-4">{u.email}</td>
                    <td className="p-4 font-bold uppercase text-[#176B9B]">{u.role}</td>
                    <td className="p-4">{u.is_suspended ? 'Suspended' : 'Active'}</td>
                    <td className="p-4">
                      {u.role !== 'admin' && (
                        <button
                          onClick={() => handleToggleSuspend(u)}
                          className="rounded-full border border-slate-300 px-3.5 py-1 text-xs font-bold hover:border-[#23833D]"
                        >
                          {u.is_suspended ? 'Reactivate' : 'Suspend'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'complaints' && (
          <div className="space-y-3">
            {complaints.length === 0 ? (
              <p className="text-sm text-slate-500">No complaints filed.</p>
            ) : (
              complaints.map((c) => (
                <div key={c.id} className="flex items-center justify-between rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div>
                    <p className="font-bold text-[#172A36]">{c.subject}</p>
                    <p className="text-xs text-slate-500">{c.user_name} ({c.user_email}) · Status: {c.status}</p>
                    <p className="mt-1 text-xs text-slate-600">{c.description}</p>
                  </div>
                  {c.status !== 'resolved' && (
                    <button
                      onClick={() => handleResolveComplaint(c.id)}
                      className="rounded-full bg-[#DFFF00] px-4 py-1.5 text-xs font-extrabold text-[#172A36]"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {tab === 'media' && (
          <div className="space-y-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await apiFetch('/admin/media', { method: 'POST', body: JSON.stringify(mediaForm) });
                setMsg(`Media '${mediaForm.section_key}' published.`);
                loadAll();
              }}
              className="grid gap-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-2"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold uppercase text-[#172A36] sm:col-span-2">
                <ImageIcon className="h-5 w-5 text-[#23833D]" /> Update Homepage & Category Media
              </h2>
              <input
                required
                value={mediaForm.section_key}
                onChange={(e) => setMediaForm({ ...mediaForm, section_key: e.target.value })}
                placeholder="Section Key (e.g. hero_landscape, sport_football)"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <input
                required
                value={mediaForm.title}
                onChange={(e) => setMediaForm({ ...mediaForm, title: e.target.value })}
                placeholder="Title"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36]"
              />
              <input
                required
                value={mediaForm.image_url}
                onChange={(e) => setMediaForm({ ...mediaForm, image_url: e.target.value })}
                placeholder="Image URL (Unsplash or uploaded /uploads/...)"
                className="rounded-full border border-slate-200 bg-[#F3F9F5] px-4 py-2.5 text-sm text-[#172A36] sm:col-span-2"
              />
              {mediaForm.image_url && (
                <div className="h-40 overflow-hidden rounded-2xl border border-slate-200 sm:col-span-2">
                  <SmartImage src={mediaForm.image_url} alt="Preview" className="h-full w-full object-cover" />
                </div>
              )}
              <button type="submit" className="rounded-full bg-[#DFFF00] py-3 text-xs font-extrabold uppercase text-[#172A36] sm:col-span-2">
                Publish Media
              </button>
            </form>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {mediaList.map((m) => (
                <div key={m.id} className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
                  <div className="h-36">
                    <SmartImage src={m.image_url} alt={m.title} width={600} className="h-full w-full object-cover" />
                  </div>
                  <div className="p-4">
                    <span className="font-mono text-[11px] font-bold text-[#176B9B]">{m.section_key}</span>
                    <p className="font-display text-sm font-bold text-[#172A36]">{m.title}</p>
                    <button
                      onClick={() => setMediaForm({ section_key: m.section_key, title: m.title, image_url: m.image_url, alt_text: m.alt_text || '', is_active: m.is_active })}
                      className="mt-2 rounded-full border border-slate-200 px-3 py-1 text-[11px] font-bold text-[#23833D] hover:border-[#23833D]"
                    >
                      Edit / Preview
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'logs' && (
          <div className="space-y-2">
            {logs.map((l) => (
              <div key={l.id} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 py-3.5 text-xs shadow-sm">
                <span className="text-[#172A36]">
                  <strong className="text-[#176B9B]">{l.admin_name}</strong> · {l.action} ({l.target_type} #{l.target_id})
                </span>
                <span className="text-slate-400">{new Date(l.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
