import {
  AlertCircle,
  Banknote,
  CheckCircle2,
  Cloud,
  FileSignature,
  FileText,
  Home as HomeIcon,
  ImagePlus,
  Images,
  Info,
  MapPin,
  Settings as SettingsIcon,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useInboxWatcher } from '../app/inbox';
import { createWorksFromPhotos } from '../app/photos';
import { useSyncEngine } from '../app/sync';
import type { Db } from '../db/db';
import { homeStats } from '../domain/dashboard';
import { loadSettings, type Settings } from '../domain/settings';
import { plural } from '../domain/util';
import type { AppInfo, Platform, PhotoSource } from '../platform/types';
import { AppContext, useApp, useLive, type AppCtx, type Toast } from './context';
import { href, navigate, useRoute, type Route } from './router';
import { WelcomeDialog } from './dialogs/WelcomeDialog';
import { ConsignmentDetail, Consignments } from './screens/Consignments';
import { Home } from './screens/Home';
import { Inventory } from './screens/Inventory';
import { PlaceDetail, Places } from './screens/Places';
import { Documents, Sales } from './screens/Sales';
import { SettingsScreen } from './screens/Settings';
import { SyncContext, useSync } from './sync-context';
import { WorkDetail } from './screens/WorkDetail';

const iconUrl = `${import.meta.env.BASE_URL}icon-256.png`;

function Sidebar({ route }: { route: Route }) {
  const { platform, info } = useApp();
  const sync = useSync();
  const { data } = useLive((db) => homeStats(db));
  const unpaid = useLive((db) =>
    db.value<number>('SELECT count(*) FROM sales WHERE paid_amount < net_amount - 0.005'),
  ).data;
  const active = (names: string[]) => (names.includes(route.name) ? 'nav-item active' : 'nav-item');
  const syncState = sync?.status?.state;
  return (
    <aside className="sidebar">
      <a className="brand" href={href('/')}>
        <img src={iconUrl} alt="" />
        <span>Easelkeep</span>
      </a>
      <a className={active(['home'])} href={href('/')}>
        <HomeIcon /> Home
      </a>
      <a className={active(['inventory', 'work'])} href={href('/inventory')}>
        <Images /> Inventory
        {data?.needsReview ? (
          <span className="nav-badge">{data.needsReview} new</span>
        ) : data ? (
          <span className="nav-badge">{data.works}</span>
        ) : null}
      </a>
      <a className={active(['places', 'place'])} href={href('/places')}>
        <MapPin /> Places
        {data?.out ? <span className="nav-badge">{data.out} out</span> : null}
      </a>
      <a className={active(['consignments', 'consignment'])} href={href('/consignments')}>
        <FileSignature /> Consignments
      </a>
      <a className={active(['sales'])} href={href('/sales')}>
        <Banknote /> Sales
        {unpaid ? <span className="nav-badge hot">{unpaid}</span> : null}
      </a>
      <a className={active(['documents'])} href={href('/documents')}>
        <FileText /> Documents
      </a>
      <div className="sidebar-foot">
        {platform.kind === 'demo' ? (
          <div className="demo-ribbon">
            <b>Browser demo.</b> Sample data lives in this tab and resets on reload. Drop your own
            photos to try it.
          </div>
        ) : (
          <a className="lib-card" href={href('/settings')} style={{ textDecoration: 'none' }}>
            <strong>Library on this computer</strong>
            <span className="truncate" title={info.libraryPath ?? ''}>
              {info.libraryPath?.split(/[\\/]/).pop()}
            </span>
            <span className="row">
              <span
                className={`dot ${!sync?.status ? 'off' : syncState === 'conflict' || sync.error ? 'bad' : syncState === 'in_sync' ? '' : 'warn'}`}
              />
              {!sync?.status
                ? 'Not syncing'
                : sync.busy
                  ? 'Syncing…'
                  : syncState === 'in_sync'
                    ? 'Synced'
                    : syncState === 'conflict'
                      ? 'Sync needs you'
                      : syncState === 'remote_ahead'
                        ? 'Newer copy in folder'
                        : 'Changes to sync'}
              <Cloud size={13} style={{ marginLeft: 'auto', color: 'var(--muted)' }} />
            </span>
          </a>
        )}
        <a className={active(['settings'])} href={href('/settings')}>
          <SettingsIcon /> Settings
        </a>
      </div>
    </aside>
  );
}

function Screen({ route, onAddPhotos }: { route: Route; onAddPhotos: () => void }) {
  switch (route.name) {
    case 'inventory':
      return <Inventory route={route} onAddPhotos={onAddPhotos} />;
    case 'work':
      return route.id ? <WorkDetail key={route.id} id={route.id} /> : null;
    case 'places':
      return <Places />;
    case 'place':
      return route.id ? <PlaceDetail key={route.id} id={route.id} /> : null;
    case 'consignments':
      return <Consignments />;
    case 'consignment':
      return route.id ? <ConsignmentDetail key={route.id} id={route.id} /> : null;
    case 'sales':
      return <Sales route={route} />;
    case 'documents':
      return <Documents />;
    case 'settings':
      return <SettingsScreen />;
    default:
      return <Home onAddPhotos={onAddPhotos} />;
  }
}

export function App(props: { db: Db; platform: Platform; info: AppInfo; settings: Settings }) {
  const { db, platform } = props;
  const route = useRoute();
  const [info, setInfo] = useState(props.info);
  const [settings, setSettings] = useState(props.settings);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<ReactNode>(null);
  const [dropping, setDropping] = useState(false);
  const toastId = useRef(0);

  const toast = useCallback<AppCtx['toast']>((message, kind = 'info', action) => {
    const id = ++toastId.current;
    setToasts((t) => [...t.slice(-3), { id, kind, message, action }]);
    setTimeout(
      () => setToasts((t) => t.filter((x) => x.id !== id)),
      kind === 'error' ? 8000 : 4500,
    );
  }, []);

  const reloadSettings = useCallback(async () => setSettings(await loadSettings(db)), [db]);

  const attempt = useCallback<AppCtx['attempt']>(
    async (fn, success) => {
      try {
        const result = await fn();
        if (success) toast(success, 'ok');
        return result;
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error');
        return undefined;
      }
    },
    [toast],
  );

  const openDialog = useCallback<AppCtx['openDialog']>((render) => {
    const close = () => setDialog(null);
    setDialog(render(close));
  }, []);

  const ctx = useMemo<AppCtx>(
    () => ({ db, platform, info, setInfo, settings, reloadSettings, toast, attempt, openDialog }),
    [db, platform, info, settings, reloadSettings, toast, attempt, openDialog],
  );

  const sync = useSyncEngine(db, platform, settings, reloadSettings);

  const importPhotos = useCallback(
    async (sources: PhotoSource[]) => {
      if (!sources.length) return;
      toast(`Adding ${plural(sources.length, 'photo')}…`);
      const results = await createWorksFromPhotos({ db, platform, settings }, sources);
      const ok = results.filter((r) => r.workId);
      const failed = results.filter((r) => r.error);
      if (failed.length) toast(`${failed.length} could not be read: ${failed[0]!.error}`, 'error');
      if (ok.length === 1) navigate(`/work/${ok[0]!.workId}`);
      else if (ok.length > 1) {
        navigate('/inventory?filter=review');
        toast(`${plural(ok.length, 'new record')} created — give them a quick look`, 'ok');
      }
    },
    [db, platform, settings, toast],
  );

  const pickPhotos = useCallback(async () => {
    const sources = await attempt(() => platform.pickPhotos());
    if (sources?.length) await importPhotos(sources);
  }, [attempt, importPhotos, platform]);

  useEffect(
    () => platform.onPhotoDrop((s) => void importPhotos(s), setDropping),
    [platform, importPhotos],
  );

  useInboxWatcher(db, platform, settings, (count, failed) => {
    if (count)
      toast(`${plural(count, 'new record')} from your photo inbox`, 'ok', {
        label: 'Review',
        run: () => navigate('/inventory?filter=review'),
      });
    if (failed.length) toast(`Couldn’t read ${failed[0]}`, 'error');
  });

  useEffect(() => {
    if (!settings.onboarded) openDialog((close) => <WelcomeDialog close={close} />);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const titles: Record<string, string> = {
      inventory: 'Inventory',
      places: 'Places',
      consignments: 'Consignments',
      sales: 'Sales',
      documents: 'Documents',
      settings: 'Settings',
    };
    document.title = titles[route.name] ? `${titles[route.name]} · Easelkeep` : 'Easelkeep';
  }, [route.name]);

  return (
    <AppContext.Provider value={ctx}>
      <SyncContext.Provider value={sync}>
        <div className="app">
          <Sidebar route={route} />
          <main className="main">
            <Screen route={route} onAddPhotos={pickPhotos} />
          </main>
        </div>
        {dialog}
        {dropping && (
          <div className="drop-overlay">
            <div className="inner">
              <ImagePlus />
              <h2>Drop to create records</h2>
              <p className="muted">One new work per photo</p>
            </div>
          </div>
        )}
        <div className="toasts" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>
              {t.kind === 'error' ? <AlertCircle /> : t.kind === 'ok' ? <CheckCircle2 /> : <Info />}
              <div className="grow">
                {t.message}
                {t.action && (
                  <div>
                    <button onClick={t.action.run}>{t.action.label}</button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </SyncContext.Provider>
    </AppContext.Provider>
  );
}
