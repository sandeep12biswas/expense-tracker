import { UpdatePrompt } from './components/UpdatePrompt';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { APP_NAME } from './pwa/manifest';

/** Placeholder shell: the full responsive layout arrives with US-009. */
export function App() {
  const online = useOnlineStatus();

  return (
    <>
      <main className="shell">
        <img
          className="logo"
          src={`${import.meta.env.BASE_URL}icon.svg`}
          alt=""
          width={72}
          height={72}
        />
        <h1>{APP_NAME}</h1>
        <p className="tagline">Private, offline-first expense tracking for your household.</p>
        <p className={online ? 'status' : 'status offline'} data-testid="network-status">
          {online ? 'Online' : 'Offline – everything still works'}
        </p>
        <p className="version">Version {__APP_VERSION__}</p>
      </main>
      <UpdatePrompt />
    </>
  );
}
