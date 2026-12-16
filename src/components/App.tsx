'use client';
/**
 * Clinic Compass UI, port of the supplied Stitch design (2026-12-16):
 * a transit departure board / field compass for budget Android phones in
 * bright sunlight. Ink-teal on warm paper, flat bordered surfaces, no
 * gradients or shadows, Space Grotesk metrics, Inter body, 48px targets,
 * and the signature 4-bar queue meter, always paired with a word label.
 *
 * The design is mapped onto the real app, never the other way round:
 * every clinic is a labelled fictional demo clinic from the seed, queues
 * are the decay-weighted community reports (unknown stays unknown), the QR
 * is generated on this device, and there is no fake sign-in, fake metric
 * or "live" claim anywhere. When Supabase env vars are set the same
 * labelled demo clinics load from Supabase; otherwise the bundled demo
 * dataset runs and the UI says so.
 */
import { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { demoDataset } from '@/lib/seed';
import { loadDataset, submitClosureFlag, submitQueueReport } from '@/lib/data';
import { ageLabel, BAND_LABEL, lagosParts, rankClinics, type Ranked } from '@/lib/ranking';
import { SERVICES, serviceLabel, type Band, type ClosureFlag, type Dataset, type QueueReport, type Service } from '@/lib/types';
import { deviceHash, idbAll, idbDelete, idbPut, type Slip } from '@/lib/storage';

type View = 'home' | 'detail' | 'report' | 'slip' | 'saved' | 'about' | 'admin' | 'lowdata';
type BandOrUnknown = Band | 'UNKNOWN';

const BANDS: { id: Band; label: string; sub: string }[] = [
  { id: 'SHORT', label: 'Short', sub: 'Almost nobody waiting' },
  { id: 'MODERATE', label: 'Moderate', sub: 'A few people ahead' },
  { id: 'LONG', label: 'Long', sub: 'Expect a real wait' },
  { id: 'VERY_LONG', label: 'Very long', sub: 'Packed right now' },
];
/** Meter/card tint per band, as in the supplied screens. */
const TINT: Record<BandOrUnknown, string> = {
  SHORT: 'bg-lime-tint', MODERATE: 'bg-amber-tint', LONG: 'bg-amber-tint',
  VERY_LONG: 'bg-coral-tint', UNKNOWN: 'bg-mist',
};
const HOVER: Record<Band, string> = {
  SHORT: 'hover:bg-lime-tint', MODERATE: 'hover:bg-amber-tint',
  LONG: 'hover:bg-amber-tint', VERY_LONG: 'hover:bg-coral-tint',
};

/** Compact report age for the meter badge: "6m ago", never a guessed time. */
function compactAge(iso: string | undefined, now: Date) {
  if (!iso) return 'no report';
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ${m % 60}m ago`;
}
const lagosTime = (d: Date) =>
  d.toLocaleTimeString('en-NG', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const slipDate = (iso: string) =>
  `${new Date(iso).toLocaleDateString('en-NG', { timeZone: 'Africa/Lagos', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')} · ${lagosTime(new Date(iso))}`;

/* ------------------------------------------------------------------ icons
   Inline SVG in the Material Symbols spirit of the design: no icon font,
   no network fetch, works offline and inside the app's CSP. */
const PATHS: Record<string, React.ReactNode> = {
  explore: <><circle cx="12" cy="12" r="9" /><polygon points="15.5,8.5 13,13 8.5,15.5 11,11" /></>,
  bookmark: <path d="M7 4h10v16l-5-3.5L7 20z" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><circle cx="12" cy="8" r="0.5" fill="currentColor" /></>,
  tune: <><path d="M4 8h9M17 8h3M4 16h3M11 16h9" /><circle cx="15" cy="8" r="2" /><circle cx="9" cy="16" r="2" /></>,
  arrow_back: <path d="M20 12H5M10 6l-6 6 6 6" />,
  my_location: <><circle cx="12" cy="12" r="3.5" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7.5" /></>,
  call: <path d="M6 3h4l1.5 5L9 10.5a12 12 0 0 0 4.5 4.5L16 12.5l5 1.5v4a2 2 0 0 1-2 2A17 17 0 0 1 4 5a2 2 0 0 1 2-2z" />,
  share: <><circle cx="6" cy="12" r="2.5" /><circle cx="17" cy="5" r="2.5" /><circle cx="17" cy="19" r="2.5" /><path d="M8.2 10.8l6.6-4.4M8.2 13.2l6.6 4.4" /></>,
  print: <><path d="M7 8V3h10v5" /><rect x="4" y="8" width="16" height="8" rx="1" /><path d="M7 13h10v8H7z" /></>,
  check_circle: <><circle cx="12" cy="12" r="9" /><path d="M8.5 12.5l2.5 2.5 4.5-5.5" /></>,
  cloud_off: <><path d="M7 18h9.5a4 4 0 0 0 .6-7.95A6 6 0 0 0 5.6 8.4 4.5 4.5 0 0 0 7 18z" /><path d="M3.5 3.5l17 17" /></>,
  confirmation_number: <><path d="M3 8a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2.5 2.5 0 0 0 0 5v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-1a2.5 2.5 0 0 0 0-5z" /><path d="M14 6v2M14 11v2M14 16v2" /></>,
};
function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {PATHS[name]}
    </svg>
  );
}

/** The supplied compass mark: lime ring, lime north needle, paper south. */
function Mark({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="10" stroke="#C8F169" strokeWidth="2" />
      <polygon points="12,5 15,12 12,11 9,12" fill="#C8F169" />
      <polygon points="12,19 9,12 12,13 15,12" fill="#F7F3E8" />
    </svg>
  );
}

/** Signature 4-bar queue meter. Ink bars filled, mist bars empty, white
 *  outlined bars when unknown. Colour is never the only signal: callers
 *  always pair this with the band word. */
function Meter({ band, size = 'sm' }: { band: BandOrUnknown; size?: 'sm' | 'md' | 'lg' }) {
  const n = band === 'UNKNOWN' ? 0 : BANDS.findIndex((b) => b.id === band) + 1;
  const dims = {
    sm: { w: 'w-1.5', h: ['h-1.5', 'h-2.5', 'h-3.5', 'h-4'], box: 'h-4' },
    md: { w: 'w-2', h: ['h-2.5', 'h-4', 'h-6', 'h-8'], box: 'h-8' },
    lg: { w: 'w-2.5', h: ['h-3', 'h-5', 'h-7', 'h-9'], box: 'h-9' },
  }[size];
  return (
    <span className={`inline-flex items-end gap-xs ${dims.box}`} aria-hidden="true">
      {dims.h.map((h, i) => (
        <span key={h} className={`${dims.w} ${h} rounded-xs ${i < n ? 'bg-ink-teal'
          : band === 'UNKNOWN' ? 'bg-surface-card border border-muted-ink' : 'bg-mist border border-border-subtle'}`} />
      ))}
    </span>
  );
}

/** Meter + word + report age, in the band's tint, the result-card badge. */
function QueueBadge({ r, now }: { r: Ranked; now: Date }) {
  const unknown = r.queue.band === 'UNKNOWN';
  return (
    <span className={`inline-flex items-center gap-sm ${TINT[r.queue.band]} border ${unknown ? 'border-border-subtle' : 'border-ink-teal'} px-sm py-xs rounded-xs`}>
      <Meter band={r.queue.band} />
      <span className="font-label text-label-sm text-ink-teal tabular-nums">
        {BAND_LABEL[r.queue.band]} · {compactAge(r.queue.latest?.reportedAt, now)}
      </span>
    </span>
  );
}

const DemoBadge = ({ children = 'Demo data' }: { children?: string }) => (
  <span className="font-label text-label-sm bg-mist text-on-mist px-sm py-xs rounded-xs shrink-0">{children}</span>
);

function BrandHeader({ badge = 'Abuja · Demo data', onHome }: { badge?: string; onHome: () => void }) {
  return (
    <header className="bg-ink-teal text-on-ink-teal px-lg py-md flex items-center justify-between gap-sm border-b-2 border-ink-teal">
      <button onClick={onHome} aria-label="Clinic Compass home"
        className="flex items-center gap-sm min-w-0 min-h-tap-min -my-sm text-left">
        <Mark />
        <span className="font-headline text-metric-sm tracking-wider uppercase truncate">Clinic Compass</span>
      </button>
      <DemoBadge>{badge}</DemoBadge>
    </header>
  );
}

function SubHeader({ title, backLabel, onBack }: { title: string; backLabel: string; onBack: () => void }) {
  return (
    <header className="bg-ink-teal text-on-ink-teal px-lg py-sm flex items-center justify-between gap-sm border-b-2 border-ink-teal">
      <button onClick={onBack} aria-label={backLabel}
        className="min-h-tap-min min-w-[48px] -ml-sm inline-flex items-center justify-center text-on-ink-teal hover:bg-mist hover:text-ink-teal rounded-[6px] transition-colors duration-tap-feedback">
        <Icon name="arrow_back" size={22} />
      </button>
      <span className="font-headline text-metric-sm uppercase tracking-wider truncate">{title}</span>
      <DemoBadge />
    </header>
  );
}

interface Feedback { kind: 'sent' | 'offline' | 'device' | 'limited'; title: string; sub: string }

export default function App() {
  const [data, setData] = useState<Dataset>(() => demoDataset());
  const [localReports, setLocalReports] = useState<QueueReport[]>([]);
  const [closures, setClosures] = useState<ClosureFlag[]>([]);
  const [view, setView] = useState<View>('home');
  const [areaId, setAreaId] = useState('gwarinpa');
  const [service, setService] = useState<Service>('GENERAL');
  const [showClosed, setShowClosed] = useState(false);
  const [selected, setSelected] = useState('clinic-1');
  const [origin, setOrigin] = useState<{ lat: number; lng: number } | null>(null);
  const [slips, setSlips] = useState<Slip[]>([]);
  const [slip, setSlip] = useState<Slip | null>(null);
  const [qr, setQr] = useState('');
  const [notice, setNotice] = useState('');
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [online, setOnline] = useState(true);
  const [now, setNow] = useState(() => new Date());
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
    // External systems only available after mount (URL, connectivity);
    // reading them in render would break hydration of the server HTML.
    /* eslint-disable react-hooks/set-state-in-effect */
    const q = new URLSearchParams(location.search);
    const v = q.get('view') as View | null;
    if (v && ['home', 'detail', 'report', 'slip', 'saved', 'about', 'admin', 'lowdata'].includes(v)) setView(v);
    setOnline(navigator.onLine);
    /* eslint-enable react-hooks/set-state-in-effect */
    const on = () => setOnline(true), off = () => setOnline(false);
    addEventListener('online', on); addEventListener('offline', off);
    loadDataset().then(setData).catch(() => {});
    idbAll<QueueReport>('reports').then(setLocalReports);
    idbAll<Slip>('slips').then((s) => { setSlips(s); if (s.length) setSlip(s[s.length - 1]); });
    idbAll<unknown>('pending').then((p) => setPendingCount(p.length));
    const t = setInterval(() => setNow(new Date()), 60000);
    return () => { clearInterval(t); removeEventListener('online', on); removeEventListener('offline', off); };
  }, []);
  useEffect(() => {
    if (slip) QRCode.toDataURL(slip.payload, { width: 360, margin: 1, color: { dark: '#06332B', light: '#FFFFFF' } }).then(setQr).catch(() => setQr(''));
  }, [slip]);
  // Resend queued offline reports once a real backend is reachable again.
  // Server RPC still rate-limits and clamps timestamps; final rejections
  // are dropped so the queue cannot loop, transient failures stay queued.
  useEffect(() => {
    if (!online || data.source === 'demo') return;
    let cancelled = false;
    (async () => {
      const pending = await idbAll<QueueReport>('pending');
      let left = pending.length;
      for (const r of pending) {
        if (cancelled) return;
        const res = await submitQueueReport({ clinicId: r.clinicId, band: r.band, reportedAt: r.reportedAt, deviceTokenHash: r.deviceTokenHash, offline: true });
        if (!res.queued) { await idbDelete('pending', r.id); left--; }
      }
      if (!cancelled) {
        setPendingCount(left);
        if (pending.length && left < pending.length) loadDataset().then((d) => { if (!cancelled) setData(d); }).catch(() => {});
      }
    })().catch(() => {});
    return () => { cancelled = true; };
  }, [online, data.source]);

  const area = data.areas.find((a) => a.id === areaId) || data.areas[0];
  const rankedAll = useMemo(
    () => rankClinics(data.clinics, [...data.reports, ...localReports], now, origin || area, [...data.closures, ...closures]),
    [data, localReports, closures, now, origin, area]);
  const results = rankedAll.filter((r) => r.clinic.services.includes(service) && (showClosed || r.open.open));
  const current = rankedAll.find((r) => r.clinic.id === selected) || rankedAll[0];
  const areaName = (id: string) => data.areas.find((a) => a.id === id)?.name || '';
  const go = (v: View, id?: string) => { if (id) setSelected(id); setNotice(''); setFeedback(null); setView(v); scrollTo({ top: 0 }); };

  async function makeSlip(r: Ranked) {
    const code = 'CC-' + crypto.randomUUID().replace(/-/g, '').slice(0, 4).toUpperCase();
    const createdAt = new Date().toISOString();
    const s: Slip = {
      id: crypto.randomUUID(), code, clinicSlug: r.clinic.slug, clinicName: r.clinic.name,
      area: areaName(r.clinic.areaId), service: serviceLabel(service), landmark: r.clinic.landmark,
      createdAt, payload: JSON.stringify({ clinic: r.clinic.slug, service, createdAt, code, demo: true }),
    };
    await idbPut('slips', s); setSlips((x) => [...x, s]); setSlip(s); go('slip');
  }

  /* Report states, exactly as designed, but the words follow what really
     happened. With no backend connected a report is saved on this phone
     and the local ranking moves; it is never claimed as "sent" or "live". */
  async function report(band: Band) {
    const recent = localReports.find((r) => r.clinicId === current.clinic.id && Date.now() - new Date(r.reportedAt).getTime() < 30 * 60000);
    if (recent) {
      setFeedback({
        kind: 'limited', title: 'You already reported this clinic.',
        sub: `Your last report was ${ageLabel(recent.reportedAt)}. One report every 30 minutes keeps it fair.`,
      });
      return;
    }
    const t = new Date().toISOString(); const hash = await deviceHash();
    const r: QueueReport = { id: crypto.randomUUID(), clinicId: current.clinic.id, band, reportedAt: t, receivedAt: t, source: online ? 'LIVE' : 'OFFLINE_SYNC', deviceTokenHash: hash };
    await idbPut('reports', r);
    const sent = online
      ? await submitQueueReport({ clinicId: r.clinicId, band: r.band, reportedAt: r.reportedAt, deviceTokenHash: hash })
      : { ok: false, queued: true, code: 'offline' };
    if (sent.queued && data.source !== 'demo') { await idbPut('pending', r); setPendingCount((x) => x + 1); }
    setLocalReports((x) => [...x, r]);
    if (sent.ok) setFeedback({ kind: 'sent', title: 'Thank you. The ranking just moved.', sub: `${current.clinic.name} now shows ${BAND_LABEL[band]} (just now).` });
    else if (!online) setFeedback({ kind: 'offline', title: 'Saved on this phone.', sub: data.source !== 'demo' ? 'You can close this page. It counts in the ranking on this phone and will resend when you are back online.' : 'You can close this page. It counts in the ranking on this phone; no backend is connected in this demo.' });
    else setFeedback({ kind: 'device', title: 'Thank you. The ranking just moved.', sub: `Demo mode: your ${BAND_LABEL[band].toLowerCase()} report for ${current.clinic.name} is saved on this phone, not sent to a server.` });
    scrollTo({ top: 0 });
  }

  async function closedFlag() {
    const hash = await deviceHash();
    const c = { id: crypto.randomUUID(), clinicId: current.clinic.id, reportedAt: new Date().toISOString(), deviceTokenHash: hash };
    setClosures((x) => [...x, c]);
    if (online) await submitClosureFlag({ clinicId: c.clinicId, reportedAt: c.reportedAt, deviceTokenHash: hash });
    setFeedback({
      kind: online ? 'device' : 'offline', title: 'Thank you for flagging it.',
      sub: 'One closed report is shown honestly; two independent reports demote a clinic in the ranking.',
    });
    scrollTo({ top: 0 });
  }

  function locate() {
    navigator.geolocation?.getCurrentPosition(
      (p) => { setOrigin({ lat: p.coords.latitude, lng: p.coords.longitude }); setNotice('Using your location for distance only. It is not stored.'); },
      () => setNotice('Location is off. No problem, pick your area instead.'), { timeout: 6000 });
  }

  let body: React.ReactNode;

  /* ---------------------------------------------------------- low data */
  if (view === 'lowdata') {
    const list = rankedAll.filter((r) => r.clinic.services.includes(service)).slice(0, 10);
    body = (
      <div className="w-full max-w-[390px] mx-auto min-h-screen flex flex-col bg-warm-paper border-x border-border-subtle"
        style={{ fontFamily: 'system-ui, -apple-system, sans-serif' }}>
        <header className="bg-ink-teal text-on-ink-teal px-lg py-md flex items-center justify-between gap-sm border-b-2 border-ink-teal">
          <span className="text-metric-sm font-bold uppercase tracking-wider">Clinic Compass</span>
          <span className="text-label-sm bg-mist text-on-mist px-sm py-xs rounded-xs font-bold">Low-data · Text only</span>
        </header>
        <main className="flex-1 px-lg py-lg flex flex-col gap-lg">
          <div className="flex flex-col gap-xs">
            <h1 className="text-headline-md font-bold text-ink-teal">Open clinics (Low-data)</h1>
            <p className="text-body-sm text-muted-ink">No images, no icons, system fonts only. Abuja · Demo data. Not for emergencies.</p>
          </div>
          <div className="flex flex-col gap-xs">
            <label htmlFor="lowdata-area" className="text-label-sm font-bold text-ink-teal uppercase">Area</label>
            <select id="lowdata-area" value={areaId} onChange={(e) => { setAreaId(e.target.value); setOrigin(null); }}
              className="min-h-tap-min w-full bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] px-md text-body-lg">
              {data.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <ol className="flex flex-col gap-md list-none p-0 m-0">
            {list.map((r, i) => (
              <li key={r.clinic.id} className={`${r.open.open ? 'bg-surface-card border-2 border-ink-teal' : 'bg-mist border border-border-subtle'} rounded-[6px] p-lg flex flex-col gap-xs`}>
                <div className="flex items-baseline justify-between gap-sm">
                  <h2 className="text-headline-sm font-bold text-ink-teal min-w-0">
                    <button onClick={() => go('detail', r.clinic.id)} className="text-left min-h-tap-min">{i + 1}. {r.clinic.name}</button>
                  </h2>
                  <span className="text-metric-sm font-bold text-ink-teal tabular-nums shrink-0">{r.distanceKm.toFixed(1)} km</span>
                </div>
                <p className="text-body-md text-ink-teal">
                  {r.open.open ? r.open.label : `Closed now (${r.open.label})`}
                  {r.open.closingSoon ? ' (Closing soon)' : ''} | Queue: {BAND_LABEL[r.queue.band]} ({compactAge(r.queue.latest?.reportedAt, now)})
                </p>
                <p className="text-body-sm text-muted-ink">Landmark: {r.clinic.landmark}</p>
              </li>
            ))}
          </ol>
          <footer className="pt-sm border-t border-border-subtle flex items-center justify-between gap-sm">
            <span className="text-label-sm font-bold text-muted-ink uppercase">Not for emergencies</span>
            <button onClick={() => go('home')} className="min-h-tap-min inline-flex items-center text-label-md font-bold text-ink-teal underline">Standard mode</button>
          </footer>
        </main>
      </div>
    );
    return body;
  }

  /* ------------------------------------------------------------ detail */
  if (view === 'detail' && current) {
    const today = lagosParts(now).day;
    const hoursOf = (d: number) => current.clinic.hours.find((h) => h.dayOfWeek === d);
    const hoursText = (d: number) => {
      const h = hoursOf(d);
      return !h || h.isClosed ? 'Closed' : h.opensAt === h.closesAt ? '24 hours' : `${h.opensAt} – ${h.closesAt}`;
    };
    const all = [...data.reports, ...localReports].filter((r) => r.clinicId === current.clinic.id);
    // Clock-hour cells in Abuja time, as designed (07:00, 08:00, ...),
    // each showing the latest real report inside that hour, or none.
    const intoHour = (lagosParts(now).minutes % 60) * 60000 + now.getSeconds() * 1000 + now.getMilliseconds();
    const thisHour = now.getTime() - intoHour;
    const buckets = Array.from({ length: 4 }, (_, i) => {
      const start = thisHour - (3 - i) * 3600e3, end = start + 3600e3;
      const inBucket = all.filter((r) => { const t = new Date(r.reportedAt).getTime(); return t >= start && t < end; })
        .sort((a, b) => +new Date(b.reportedAt) - +new Date(a.reportedAt));
      return { label: lagosTime(new Date(start)), band: inBucket[0]?.band as Band | undefined, latest: i === 3 };
    });
    const days = [['Monday', 1], ['Tuesday', 2], ['Wednesday', 3], ['Thursday', 4], ['Friday', 5], ['Saturday', 6], ['Sunday', 0]] as [string, number][];
    body = (<>
      <SubHeader title="Clinic Detail" backLabel="Back to results" onBack={() => go('home')} />
      <main className="flex-1 px-lg pt-lg pb-44 flex flex-col gap-xl">
        <section className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-lg text-ink-teal text-balance">{current.clinic.name}</h1>
          <p className="font-body text-body-md text-muted-ink tabular-nums">{areaName(current.clinic.areaId)}, Abuja · {current.distanceKm.toFixed(1)} km away</p>
        </section>

        <section aria-label="Current queue" className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-md">
          <div className="flex items-center justify-between gap-sm">
            <span className="font-label text-label-sm text-muted-ink uppercase">Community-reported queue</span>
            <span className={`font-label text-label-sm ${current.queue.band === 'UNKNOWN' ? 'bg-mist' : 'bg-signal-lime'} text-ink-teal border border-ink-teal px-sm py-xs rounded-xs tabular-nums`}>
              {compactAge(current.queue.latest?.reportedAt, now)}
            </span>
          </div>
          <div className="flex items-end justify-between gap-md">
            <div className="flex flex-col gap-xs min-w-0">
              <span className="font-headline text-metric-lg text-ink-teal">{BAND_LABEL[current.queue.band]}</span>
              <span className="font-body text-body-md text-muted-ink tabular-nums">
                {current.queue.band === 'UNKNOWN' ? 'No fresh report. We will not guess.'
                  : `${current.queue.count} report${current.queue.count === 1 ? '' : 's'} in 4 hours`}
              </span>
            </div>
            <div className={`inline-flex items-end px-md py-sm ${TINT[current.queue.band]} border border-ink-teal rounded-[6px] shrink-0`}>
              <Meter band={current.queue.band} size="lg" />
            </div>
          </div>
        </section>

        {current.reportedClosed > 0 && (
          <p className="bg-amber-tint border-2 border-ink-teal rounded-[6px] p-md font-label text-label-md text-ink-teal">
            {current.reportedClosed} {current.reportedClosed === 1 ? 'person' : 'people'} reported this closed recently.
          </p>
        )}

        <section aria-label="4-hour queue history" className="flex flex-col gap-sm">
          <h2 className="font-headline text-headline-sm text-ink-teal">Last 4 hours</h2>
          <div className="grid grid-cols-4 gap-xs">
            {buckets.map((b) => (
              <div key={b.label} className={`${b.band ? TINT[b.band] : 'bg-surface-card'} ${b.latest && b.band ? 'border-2 border-ink-teal' : b.band ? 'border border-ink-teal' : 'border border-border-subtle'} rounded-[6px] p-sm flex flex-col items-center gap-xs text-center min-w-0`}>
                <span className={`font-metric text-metric-sm tabular-nums ${b.band ? 'text-ink-teal' : 'text-muted-ink'}`}>{b.label}</span>
                {b.band ? <><Meter band={b.band} /><span className="font-label text-label-sm text-ink-teal">{BAND_LABEL[b.band]}</span></>
                  : <span className="font-body text-body-sm text-muted-ink">no report</span>}
              </div>
            ))}
          </div>
        </section>

        <section aria-label="Today's opening hours" className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex items-center justify-between gap-sm">
          <div className="flex flex-col gap-xs min-w-0">
            <span className="font-label text-label-sm text-muted-ink uppercase">Today&apos;s hours</span>
            <span className="font-headline text-headline-sm text-ink-teal tabular-nums">{hoursText(today)}</span>
          </div>
          <span className={`font-label text-label-md ${current.open.closingSoon ? 'bg-amber' : current.open.open ? 'bg-signal-lime' : 'bg-coral'} text-ink-teal border border-ink-teal px-md py-xs rounded-xs shrink-0`}>
            {current.open.closingSoon ? 'Closing soon' : current.open.open ? 'Open now' : current.open.label}
          </span>
        </section>

        <section aria-label="Weekly opening hours" className="flex flex-col gap-sm">
          <h2 className="font-headline text-headline-sm text-ink-teal">Weekly hours</h2>
          <div className="bg-surface-card border border-ink-teal rounded-md overflow-hidden">
            <table className="w-full text-left border-collapse"><tbody>
              {days.map(([name, d], i) => (
                <tr key={name} className={`${i < 6 ? 'border-b border-border-subtle' : ''} ${d === today ? 'bg-lime-tint' : ''}`}>
                  <th scope="row" className={`py-sm px-md font-label text-label-md ${hoursText(d) === 'Closed' ? 'text-muted-ink' : 'text-ink-teal'}`}>
                    {name}{d === today ? ' (Today)' : ''}
                  </th>
                  <td className={`py-sm px-md tabular-nums text-right ${hoursText(d) === 'Closed' ? 'font-label text-label-md text-muted-ink' : 'font-metric text-metric-sm text-ink-teal'}`}>{hoursText(d)}</td>
                </tr>
              ))}
            </tbody></table>
          </div>
        </section>

        <section aria-label="Available services" className="flex flex-col gap-sm">
          <h2 className="font-headline text-headline-sm text-ink-teal">Services</h2>
          <div className="flex flex-wrap gap-sm">
            {current.clinic.services.map((s) => (
              <span key={s} className="bg-mist text-on-mist border border-ink-teal px-md py-xs rounded-[6px] font-label text-label-md">{serviceLabel(s)}</span>
            ))}
          </div>
        </section>

        <section aria-label="Directions and contact" className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-md">
          <div className="flex flex-col gap-xs">
            <h2 className="font-headline text-headline-sm text-ink-teal">Landmark directions</h2>
            <p className="font-body text-body-md text-ink-teal">{current.clinic.landmark}. {current.clinic.address}.</p>
          </div>
          {current.clinic.phone && (
            <a href={`tel:${current.clinic.phone.replace(/\s/g, '')}`}
              className="w-full min-h-tap-min px-lg py-md bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center gap-sm hover:bg-mist transition-colors duration-tap-feedback">
              <Icon name="call" /><span>Call clinic</span>
            </a>
          )}
        </section>

        <footer className="text-center pb-sm">
          <p className="font-label text-label-sm text-muted-ink">Community-reported, and it can change. Not for emergencies. Demo clinic, not a real facility.</p>
        </footer>
      </main>
      <div className="no-print fixed bottom-16 left-1/2 -translate-x-1/2 w-full max-w-[390px] bg-warm-paper border-t-2 border-ink-teal px-lg py-sm grid grid-cols-2 gap-sm z-30">
        <button onClick={() => go('report')} className="min-h-tap-min px-md py-sm bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] font-label text-label-md inline-flex items-center justify-center hover:bg-mist transition-colors duration-tap-feedback">Report queue</button>
        <button onClick={() => makeSlip(current)} className="min-h-tap-min px-md py-sm bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-md inline-flex items-center justify-center hover:bg-lime-tint transition-colors duration-tap-feedback">Make my visit slip</button>
      </div>
    </>);
  }

  /* ----------------------------------------------- queue report + states */
  else if (view === 'report' && current) {
    const stateCard = feedback && (() => {
      const offlineish = feedback.kind === 'offline' || feedback.kind === 'limited';
      return (
        <section aria-label="Report result" className="flex flex-col gap-sm">
          <span className="font-label text-label-sm text-muted-ink uppercase">
            {feedback.kind === 'offline' ? 'Offline state' : feedback.kind === 'limited' ? 'Rate limit' : 'Submission state'}
          </span>
          <div className={`${offlineish ? 'bg-amber-tint' : 'bg-signal-lime'} border-2 border-ink-teal rounded-md p-xl flex flex-col gap-md`}>
            <div className="flex items-center gap-sm">
              <Icon name={feedback.kind === 'offline' ? 'cloud_off' : 'check_circle'} size={28} />
              <span className={`font-label text-label-sm px-sm py-xs rounded-xs uppercase ${offlineish ? 'bg-amber text-on-amber border border-ink-teal' : 'bg-ink-teal text-on-ink-teal'}`}>
                {feedback.kind === 'sent' ? 'Sent' : feedback.kind === 'offline' ? 'Offline' : feedback.kind === 'limited' ? 'One per 30 min' : 'On this phone'}
              </span>
            </div>
            <h2 className="font-headline text-headline-md text-ink-teal text-balance">{feedback.title}</h2>
            <p className="font-body text-body-md text-ink-teal" role="status">{feedback.sub}</p>
            <button onClick={() => go('home')}
              className={`min-h-tap-min px-lg rounded-[6px] font-label text-label-lg inline-flex items-center justify-center ${offlineish ? 'bg-surface-card text-ink-teal border-2 border-ink-teal' : 'bg-ink-teal text-on-ink-teal'}`}>
              Back to open clinics
            </button>
          </div>
        </section>
      );
    })();
    body = (<>
      <SubHeader title={feedback ? 'Report States' : 'Report Queue'} backLabel="Back to clinic" onBack={() => go('detail')} />
      <main className="flex-1 px-lg py-lg flex flex-col justify-between gap-md">
        {feedback ? <div className="flex flex-col gap-xl py-md">{stateCard}</div> : (
          <div className="flex flex-col gap-md">
            <div className="flex flex-col gap-xs">
              <p className="font-label text-label-md text-muted-ink">{current.clinic.name}</p>
              <h1 className="font-headline text-headline-lg text-ink-teal text-balance">How is the queue?</h1>
            </div>
            <div className="flex flex-col gap-sm" role="group" aria-label="Queue length options">
              {BANDS.map((b) => (
                <button key={b.id} onClick={() => report(b.id)}
                  className={`w-full min-h-[76px] bg-surface-card border-2 border-ink-teal rounded-md px-lg py-md flex items-center justify-between gap-md text-left ${HOVER[b.id]} transition-colors duration-tap-feedback`}>
                  <span className="flex flex-col gap-xs min-w-0">
                    <span className="font-headline text-headline-sm text-ink-teal">{b.label}</span>
                    <span className="font-body text-body-md text-muted-ink">{b.sub}</span>
                  </span>
                  <span className={`inline-flex items-end h-10 px-sm py-xs ${TINT[b.id]} border border-ink-teal rounded-[6px] shrink-0`}>
                    <Meter band={b.id} size="md" />
                  </span>
                </button>
              ))}
            </div>
            <div className="pt-xs text-center">
              <button onClick={closedFlag} className="min-h-tap-min px-lg font-body text-body-md text-muted-ink underline underline-offset-4 hover:text-ink-teal">
                The clinic was closed
              </button>
            </div>
          </div>
        )}
        <footer className="border-t border-border-subtle pt-sm flex items-center justify-between gap-sm">
          <span className="font-label text-label-sm text-muted-ink">No account required</span>
          <span className="font-label text-label-sm text-muted-ink">{online ? 'One report every 30 minutes' : 'You are offline'}</span>
        </footer>
      </main>
    </>);
  }

  /* ------------------------------------------------------------- slip */
  else if (view === 'slip') {
    body = (<>
      <SubHeader title="Visit Slip" backLabel="Back to clinic" onBack={() => go('detail')} />
      <main className="flex-1 px-lg py-lg flex flex-col gap-lg">
        {slip ? (<>
          <article aria-label="Clinic visit slip" className="bg-surface-card border-2 border-ink-teal rounded-md flex flex-col overflow-hidden">
            <div className="p-lg flex flex-col gap-md">
              <div className="flex items-center justify-between gap-sm">
                <span className="font-label text-label-sm bg-signal-lime text-on-signal-lime border border-ink-teal px-sm py-xs rounded-xs uppercase">Demo data</span>
                <span className="font-metric text-metric-sm text-muted-ink tabular-nums">{slipDate(slip.createdAt)}</span>
              </div>
              <div className="flex flex-col gap-xs">
                <h1 className="font-headline text-headline-md text-ink-teal text-balance">{slip.clinicName}</h1>
                <p className="font-body text-body-md text-muted-ink">{slip.area}, Abuja</p>
              </div>
              <div className="bg-mist border border-ink-teal rounded-[6px] p-md flex items-center justify-between gap-sm">
                <span className="font-label text-label-sm text-muted-ink uppercase">Service</span>
                <span className="font-headline text-headline-sm text-ink-teal">{slip.service}</span>
              </div>
            </div>
            <div className="relative flex items-center py-xs" aria-hidden="true">
              <span className="w-4 h-7 bg-warm-paper border-y-2 border-r-2 border-ink-teal rounded-r-full -ml-[2px] shrink-0" />
              <div className="flex-1 border-t-2 border-dashed border-ink-teal mx-xs" />
              <span className="w-4 h-7 bg-warm-paper border-y-2 border-l-2 border-ink-teal rounded-l-full -mr-[2px] shrink-0" />
            </div>
            <div className="p-lg flex flex-col items-center gap-md text-center">
              <div className="p-md bg-surface-card border-2 border-ink-teal rounded-[6px]">
                {qr ? /* eslint-disable-next-line @next/next/no-img-element -- device-generated QR data URL, never a network image */
                  <img src={qr} alt={`QR code for visit slip ${slip.code}`} width={160} height={160} className="block h-[160px] w-[160px]" />
                  : <p className="font-body text-body-md">QR unavailable, use the code below.</p>}
              </div>
              <div className="flex flex-col gap-xs">
                <span className="font-label text-label-sm text-muted-ink uppercase">Short code</span>
                <p className="font-metric text-metric-lg text-ink-teal tabular-nums tracking-widest">{slip.code}</p>
              </div>
              <div className="w-full border-t border-border-subtle pt-md text-left flex flex-col gap-xs">
                <span className="font-label text-label-sm text-muted-ink uppercase">Landmark</span>
                <p className="font-body text-body-md text-ink-teal">{slip.landmark}</p>
              </div>
              <div className="w-full bg-amber-tint border border-ink-teal rounded-[6px] p-md flex flex-col gap-xs text-left">
                <p className="font-label text-label-md text-ink-teal">This slip does not book an appointment or guarantee you will be seen. It is saved on this phone only.</p>
                <p className="font-label text-label-sm text-ink-teal uppercase">Not for emergencies</p>
              </div>
            </div>
          </article>
          <div className="no-print grid grid-cols-2 gap-sm">
            <button className="min-h-tap-min px-md bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center gap-sm hover:bg-lime-tint transition-colors duration-tap-feedback"
              onClick={async () => {
                const text = `Clinic Compass ${slip.code}: ${slip.clinicName}, ${slip.landmark}. Demo data; not an appointment.`;
                if (navigator.share) await navigator.share({ text }).catch(() => {});
                else { await navigator.clipboard.writeText(text); setNotice('Slip details copied.'); }
              }}>
              <Icon name="share" /><span>Share</span>
            </button>
            <button className="min-h-tap-min px-md bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center gap-sm hover:bg-mist transition-colors duration-tap-feedback"
              onClick={() => print()}>
              <Icon name="print" /><span>Print</span>
            </button>
          </div>
          {notice && <p role="status" className="font-label text-label-md">{notice}</p>}
        </>) : (
          <div className="bg-mist border-2 border-dashed border-ink-teal rounded-md p-xl flex flex-col items-center text-center gap-md">
            <Icon name="confirmation_number" size={32} />
            <div className="flex flex-col gap-xs">
              <h1 className="font-headline text-headline-sm text-ink-teal">No slip yet</h1>
              <p className="font-body text-body-md text-muted-ink">Pick a clinic and make one. No account, saved on this device.</p>
            </div>
            <button onClick={() => go('home')} className="min-h-tap-min px-xl bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center">Find an open clinic</button>
          </div>
        )}
      </main>
    </>);
  }

  /* ------------------------------------------------------------ saved */
  else if (view === 'saved') {
    body = (<>
      <BrandHeader onHome={() => go('home')} />
      <main className="flex-1 px-lg pt-lg pb-24 flex flex-col gap-lg">
        <div className="flex items-center justify-between gap-sm flex-wrap">
          <h1 className="font-headline text-headline-lg text-ink-teal">Saved slips</h1>
          <span className="font-label text-label-sm bg-signal-lime text-on-signal-lime border border-ink-teal px-sm py-xs rounded-xs uppercase">Available offline</span>
        </div>
        {pendingCount > 0 && (
          <p className="bg-amber-tint border-2 border-ink-teal rounded-[6px] p-md font-label text-label-md text-ink-teal" role="status">
            {pendingCount} offline report{pendingCount === 1 ? '' : 's'} saved on this phone, waiting to resend.
          </p>
        )}
        {slips.length ? (
          <section aria-label="Saved visit slips" className="flex flex-col gap-md">
            {slips.slice().reverse().map((s) => (
              <article key={s.id} className="w-full bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-md">
                <header className="flex items-start justify-between gap-sm">
                  <div className="flex flex-col gap-xs min-w-0">
                    <span className="font-metric text-metric-md text-ink-teal tabular-nums">{s.code}</span>
                    <h2 className="font-headline text-headline-sm text-ink-teal">{s.clinicName}</h2>
                  </div>
                  <span className="font-label text-label-sm bg-lime-tint text-ink-teal border border-ink-teal px-sm py-xs rounded-xs shrink-0">Available offline</span>
                </header>
                <div className="flex flex-col gap-xs">
                  <p className="font-body text-body-md text-ink-teal tabular-nums">{s.service} · {slipDate(s.createdAt)}</p>
                  <p className="font-body text-body-sm text-muted-ink">{s.landmark}</p>
                </div>
                <footer className="pt-sm border-t border-border-subtle flex items-center gap-sm">
                  <button onClick={() => { setSlip(s); go('slip'); }}
                    className="min-h-tap-min flex-1 px-md bg-ink-teal text-on-ink-teal rounded-[6px] font-label text-label-md inline-flex items-center justify-center">Open slip</button>
                  <button aria-label={`Remove slip ${s.code}`}
                    onClick={async () => { await idbDelete('slips', s.id); setSlips((x) => x.filter((y) => y.id !== s.id)); if (slip?.id === s.id) setSlip(null); }}
                    className="min-h-tap-min px-md bg-surface-card text-ink-teal border border-ink-teal rounded-[6px] font-label text-label-md hover:bg-coral-tint transition-colors duration-tap-feedback">Remove</button>
                </footer>
              </article>
            ))}
          </section>
        ) : (
          <section aria-label="Empty state" className="flex flex-col gap-sm">
            <div className="bg-mist border-2 border-dashed border-ink-teal rounded-md p-xl flex flex-col items-center text-center gap-md">
              <Icon name="confirmation_number" size={32} />
              <div className="flex flex-col gap-xs">
                <h2 className="font-headline text-headline-sm text-ink-teal">No saved visit slips yet</h2>
                <p className="font-body text-body-md text-muted-ink text-pretty">Make a visit slip on any clinic page to keep its landmark and code available offline, on this phone only.</p>
              </div>
              <button onClick={() => go('home')} className="min-h-tap-min px-xl bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center">Find an open clinic</button>
            </div>
          </section>
        )}
      </main>
    </>);
  }

  /* ------------------------------------------------------------ about
     No supplied screen for About: built from the same design-system tokens
     and card language, carrying the app's existing honesty copy. */
  else if (view === 'about') {
    const points: [string, string][] = [
      ['Best trip, not just nearest', 'We combine distance, a queue score that fades every 45 minutes, closing-soon risk and report confidence. Reports older than four hours do not count.'],
      ['Unknown means unknown', 'If nobody reported recently, we say so. We never invent a queue or fake exact minutes.'],
      ['Demo data', data.source !== 'demo' ? `Every clinic in this hackathon build is fictional and labelled. No real facility, patient, testimonial or metric is claimed. This session loaded the demo clinics and community reports from ${data.source === 'amplify' ? 'AWS Amplify' : 'Supabase'}.` : 'Every clinic in this hackathon build is fictional and labelled. No real facility, patient, testimonial or metric is claimed. No backend answered this session, so the bundled demo dataset is what runs.'],
      ['Private by default', 'No account for care seekers, no patient records, no health history. Slips stay on your device. Location is optional and not stored. Service categories only, never symptoms.'],
    ];
    body = (<>
      <BrandHeader onHome={() => go('home')} />
      <main className="flex-1 px-lg pt-lg pb-24 flex flex-col gap-lg">
        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-lg text-ink-teal">Honest by design.</h1>
          <p className="font-body text-body-md text-muted-ink">How Clinic Compass works, and what it does not do.</p>
        </div>
        {points.map(([h, p]) => (
          <section key={h} className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-xs">
            <h2 className="font-headline text-headline-sm text-ink-teal">{h}</h2>
            <p className="font-body text-body-md text-ink-teal">{p}</p>
          </section>
        ))}
        <p className="bg-coral-tint border-2 border-ink-teal rounded-md p-lg font-label text-label-md text-ink-teal">
          Not for emergencies. No diagnosis, triage or medical advice. A QR slip is not an appointment.
        </p>
      </main>
    </>);
  }

  else if (view === 'admin') body = <Admin data={data} setData={setData} onHome={() => go('home')} />;

  /* ------------------------------------------------------------- home */
  else {
    body = (<>
      <BrandHeader onHome={() => go('home')} />
      <main className="flex-1 px-lg pt-md pb-24 flex flex-col gap-md">
        {!online && (
          <p role="status" className="bg-amber-tint border-2 border-ink-teal rounded-[6px] p-md font-label text-label-md text-ink-teal">
            You are offline. Saved {lagosTime(new Date(data.savedAt))}, may be out of date.
          </p>
        )}
        {notice && <p role="status" className="bg-lime-tint border-2 border-ink-teal rounded-[6px] p-md font-label text-label-md text-ink-teal">{notice}</p>}

        <section aria-label="Search clinics" className="flex flex-col gap-sm">
          <h1 className="font-headline text-headline-md text-ink-teal text-balance">Find an open clinic.</h1>
          <div className="flex flex-col gap-xs">
            <div className="flex items-center justify-between gap-sm">
              <label htmlFor="area-select" className="font-label text-label-sm text-muted-ink uppercase">Area in Abuja</label>
              <button onClick={locate}
                className="min-h-tap-min px-xs font-label text-label-md text-ink-teal underline underline-offset-4 inline-flex items-center gap-xs hover:text-muted-ink">
                <Icon name="my_location" size={16} /><span>Use my location instead</span>
              </button>
            </div>
            <select id="area-select" value={areaId} onChange={(e) => { setAreaId(e.target.value); setOrigin(null); }}
              className="min-h-tap-min w-full bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] px-md font-body text-body-lg">
              {data.areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>

          <div className="flex flex-wrap gap-sm" role="group" aria-label="Service needed">
            {SERVICES.map((s) => (
              <button key={s.id} aria-pressed={service === s.id} onClick={() => setService(s.id)}
                className={`min-h-tap-min px-md py-xs rounded-[6px] font-label text-label-md inline-flex items-center justify-center transition-colors duration-tap-feedback ${service === s.id
                  ? 'bg-ink-teal text-on-ink-teal border-2 border-ink-teal'
                  : 'bg-surface-card text-ink-teal border border-border-subtle hover:border-ink-teal'}`}>
                {s.label}
              </button>
            ))}
          </div>

          <button onClick={() => document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' })}
            className="w-full min-h-tap-min px-xl py-md bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-lg inline-flex items-center justify-center gap-sm hover:bg-lime-tint transition-colors duration-tap-feedback">
            Find open clinics
          </button>
        </section>

        <section id="results" aria-label="Clinic results" className="flex flex-col gap-md pt-sm border-t-2 border-ink-teal">
          <div className="flex items-center justify-between gap-sm flex-wrap">
            <h2 className="font-headline text-headline-sm text-ink-teal">Best trip first</h2>
            <label className="min-h-tap-min inline-flex items-center gap-sm cursor-pointer select-none">
              <input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)}
                className="w-5 h-5 rounded-xs border-2 border-ink-teal accent-[#06332B]" />
              <span className="font-label text-label-md text-ink-teal">Show closed clinics</span>
            </label>
          </div>

          {results.length ? results.map((r, i) => !r.open.open ? (
            <button key={r.clinic.id} onClick={() => go('detail', r.clinic.id)}
              className="w-full bg-mist border-2 border-border-subtle rounded-md p-lg flex flex-col gap-sm text-left">
              <span className="flex items-start justify-between gap-sm">
                <span className="flex flex-col gap-xs min-w-0">
                  <span className="font-headline text-headline-sm text-ink-teal">{r.clinic.name}</span>
                  <span className="self-start font-label text-label-sm bg-coral text-on-coral px-sm py-xs rounded-xs border border-ink-teal">Closed now</span>
                </span>
                <span className="font-metric text-metric-sm text-ink-teal tabular-nums shrink-0">{r.distanceKm.toFixed(1)} km</span>
              </span>
              <span className="font-body text-body-md text-ink-teal">{r.open.label} · {r.clinic.landmark}</span>
              <span className="font-body text-body-sm text-muted-ink border-t border-border-subtle pt-sm">Excluded from open ranking because it is closed now.</span>
            </button>
          ) : (
            <button key={r.clinic.id} onClick={() => go('detail', r.clinic.id)}
              className={`w-full bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-sm text-left ${i === 0 ? 'hover:bg-lime-tint' : 'hover:bg-mist'} transition-colors duration-tap-feedback`}>
              <span className="flex items-start justify-between gap-sm">
                <span className="flex flex-col gap-xs min-w-0">
                  <span className="font-headline text-headline-sm text-ink-teal">{r.clinic.name}</span>
                  {r.open.closingSoon && (
                    <span className="self-start font-label text-label-sm bg-amber text-on-amber px-sm py-xs rounded-xs border border-ink-teal">Closing soon</span>
                  )}
                </span>
                <span className={`font-metric text-metric-sm text-ink-teal tabular-nums shrink-0 ${i === 0 ? 'bg-signal-lime' : 'bg-mist'} px-sm py-xs rounded-xs border border-ink-teal`}>
                  {r.distanceKm.toFixed(1)} km
                </span>
              </span>
              <span className="flex items-center justify-between gap-sm flex-wrap">
                <span className="font-label text-label-md text-ink-teal tabular-nums">{r.open.label}</span>
                <QueueBadge r={r} now={now} />
              </span>
              <span className="font-body text-body-md text-ink-teal">{r.clinic.landmark}</span>
              <span className="font-body text-body-sm text-muted-ink border-t border-border-subtle pt-sm">
                Ranked {i + 1}: {r.reason.charAt(0).toLowerCase() + r.reason.slice(1)}.
              </span>
            </button>
          )) : (
            <div className="bg-mist border-2 border-dashed border-ink-teal rounded-md p-xl flex flex-col gap-xs">
              <h3 className="font-headline text-headline-sm text-ink-teal">No open match here</h3>
              <p className="font-body text-body-md text-muted-ink">Try another area, or show closed clinics to see opening times. No dead end.</p>
            </div>
          )}
        </section>

        <footer className="pt-sm pb-md flex flex-col items-center gap-xs text-center">
          <p className="font-label text-label-sm text-muted-ink uppercase tracking-wide">Not for emergencies</p>
          <p className="font-body text-body-sm text-muted-ink tabular-nums">Abuja {lagosTime(now)} · Queues are community-reported · Demo data</p>
          <button onClick={() => go('lowdata')} className="min-h-tap-min px-lg font-label text-label-md text-ink-teal underline underline-offset-4">Low-data mode</button>
        </footer>
      </main>
    </>);
  }

  /* Report, its states and the slip are full-screen in the design (no
     bottom nav); every other screen keeps the ink nav bar. */
  const showNav = !['report', 'slip'].includes(view);
  const active: View = view === 'detail' ? 'home' : view;
  return (
    <div className="w-full max-w-[390px] mx-auto min-h-screen flex flex-col bg-warm-paper border-x border-border-subtle font-body antialiased">
      {body}
      {showNav && (
        <nav aria-label="Main navigation" className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-[390px] h-16 bg-ink-teal text-on-ink-teal border-t-2 border-ink-teal grid grid-cols-4 z-30">
          {([['home', 'Find', 'explore'], ['saved', 'Saved', 'bookmark'], ['about', 'About', 'info'], ['admin', 'Admin', 'tune']] as [View, string, string][]).map(([v, l, icon]) => (
            <button key={v} onClick={() => go(v)} aria-current={active === v ? 'page' : undefined}
              className={`min-h-tap-min py-sm flex flex-col items-center justify-center gap-xs transition-colors duration-tap-feedback ${active === v
                ? 'bg-signal-lime text-on-signal-lime border-r border-ink-teal'
                : 'text-on-ink-teal hover:bg-mist hover:text-ink-teal'}`}>
              <Icon name={icon} />
              <span className="font-label text-label-sm">{l}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- admin
   The supplied screen shows a clinic-code + passcode sign-in. That part is
   deliberately NOT ported: no backend is connected, so a sign-in form
   would be a fake login. The card layout, closure switch, hours, service
   grid and save confirmation are ported onto the real local demo editor. */
function Admin({ data, setData, onHome }: { data: Dataset; setData: (d: Dataset) => void; onHome: () => void }) {
  const [id, setId] = useState(data.clinics[0]?.id);
  const clinic = data.clinics.find((c) => c.id === id) || data.clinics[0];
  const [msg, setMsg] = useState('');
  if (!clinic) return null;
  const update = (patch: Partial<typeof clinic>) =>
    setData({ ...data, clinics: data.clinics.map((c) => (c.id === clinic.id ? { ...c, ...patch } : c)) });
  return (<>
    <BrandHeader badge="Admin · Demo" onHome={onHome} />
    <main className="flex-1 px-lg pt-lg pb-24 flex flex-col gap-xl">
      <section aria-label="Clinic admin, local demo" className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-md">
        <div className="flex flex-col gap-xs">
          <h1 className="font-headline text-headline-md text-ink-teal">Clinic Admin</h1>
          <p className="font-body text-body-md text-muted-ink">
            Local demo preview: changes stay in this browser session. Production admin requires an
            authenticated clinic owner through Supabase Auth or Cognito, no fake login here.
          </p>
        </div>
        <div className="flex flex-col gap-xs">
          <label htmlFor="admin-clinic" className="font-label text-label-sm text-ink-teal uppercase">Demo clinic</label>
          <select id="admin-clinic" value={id} onChange={(e) => { setId(e.target.value); setMsg(''); }}
            className="min-h-tap-min w-full bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] px-md font-body text-body-lg">
            {data.clinics.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
      </section>

      <section aria-label="Edit clinic status" className="bg-surface-card border-2 border-ink-teal rounded-md p-lg flex flex-col gap-lg">
        <div className="flex items-center justify-between gap-sm border-b border-border-subtle pb-md">
          <div className="flex flex-col gap-xs min-w-0">
            <span className="font-label text-label-sm text-muted-ink uppercase">Editing in this demo session</span>
            <h2 className="font-headline text-headline-sm text-ink-teal">{clinic.name}</h2>
          </div>
        </div>

        <div className="bg-coral-tint border-2 border-ink-teal rounded-[6px] p-md flex items-center justify-between gap-md">
          <div className="flex flex-col gap-xs min-w-0">
            <span className="font-headline text-headline-sm text-ink-teal">Temporary closure</span>
            <span className="font-body text-body-sm text-ink-teal">Mark clinic closed today</span>
          </div>
          <label className="min-h-tap-min inline-flex items-center cursor-pointer shrink-0">
            <span className="sr-only">Temporarily closed</span>
            <input type="checkbox" checked={!!clinic.tempClosedUntil}
              onChange={(e) => update({ tempClosedUntil: e.target.checked ? new Date(Date.now() + 86400e3).toISOString() : undefined })}
              className="w-6 h-6 rounded-xs border-2 border-ink-teal accent-[#06332B]" />
          </label>
        </div>

        <div className="flex flex-col gap-sm">
          <span className="font-label text-label-sm text-ink-teal uppercase">Opening hours (every day in this demo)</span>
          <div className="grid grid-cols-2 gap-sm">
            <div className="flex flex-col gap-xs">
              <label htmlFor="open-time" className="font-body text-body-sm text-muted-ink">Opens</label>
              <input id="open-time" type="time" value={clinic.hours[1]?.opensAt}
                onChange={(e) => update({ hours: clinic.hours.map((h) => ({ ...h, opensAt: e.target.value })) })}
                className="min-h-tap-min w-full bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] px-sm font-metric text-metric-sm tabular-nums" />
            </div>
            <div className="flex flex-col gap-xs">
              <label htmlFor="close-time" className="font-body text-body-sm text-muted-ink">Closes</label>
              <input id="close-time" type="time" value={clinic.hours[1]?.closesAt}
                onChange={(e) => update({ hours: clinic.hours.map((h) => ({ ...h, closesAt: e.target.value })) })}
                className="min-h-tap-min w-full bg-surface-card text-ink-teal border-2 border-ink-teal rounded-[6px] px-sm font-metric text-metric-sm tabular-nums" />
            </div>
          </div>
        </div>

        <fieldset className="flex flex-col gap-sm">
          <legend className="font-label text-label-sm text-ink-teal uppercase mb-xs">Services offered</legend>
          <div className="grid grid-cols-2 gap-sm">
            {SERVICES.map((s) => {
              const on = clinic.services.includes(s.id);
              return (
                <label key={s.id} className={`min-h-tap-min px-md ${on ? 'bg-mist border-ink-teal' : 'bg-surface-card border-border-subtle'} border rounded-[6px] flex items-center gap-sm cursor-pointer`}>
                  <input type="checkbox" checked={on}
                    onChange={(e) => update({ services: e.target.checked ? [...clinic.services, s.id] : clinic.services.filter((x) => x !== s.id) })}
                    className="w-5 h-5 rounded-xs border-2 border-ink-teal accent-[#06332B]" />
                  <span className="font-label text-label-md text-ink-teal">{s.label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <button onClick={() => setMsg('Saved in this local demo session. Nothing was sent to a server.')}
          className="min-h-tap-min w-full bg-signal-lime text-on-signal-lime border-2 border-ink-teal rounded-[6px] font-label text-label-lg hover:bg-lime-tint transition-colors duration-tap-feedback">
          Save
        </button>
        {msg && <p role="status" className="font-label text-label-md text-ink-teal bg-lime-tint border border-ink-teal rounded-[6px] p-sm text-center">{msg}</p>}
      </section>
    </main>
  </>);
}
