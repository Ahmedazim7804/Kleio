import { useState } from "react";

import { AuthCard } from "./components/AuthCard";
import { Header } from "./components/Header";
import { PageCard } from "./components/PageCard";
import { useActiveVisit } from "./hooks/useActiveVisit";
import { useSyncConnection } from "./hooks/useSyncConnection";

function App() {
  const [showAuth, setShowAuth] = useState(false);
  const { loading, ignored, tabUrl, visit, page, focusMs, shotUrl } =
    useActiveVisit();
  const { syncState, serverUrl, token, saving, feedback, save, clear } =
    useSyncConnection();

  return (
    <main className="popup" aria-label="Kleio browser extension popup">
      <Header
        syncState={syncState}
        showAuth={showAuth}
        onToggleAuth={() => setShowAuth((prev) => !prev)}
      />

      {showAuth ? (
        <AuthCard
          serverUrl={serverUrl}
          token={token}
          saving={saving}
          feedback={feedback}
          onSave={save}
          onClear={clear}
        />
      ) : (
        <PageCard
          loading={loading}
          ignored={ignored}
          tabUrl={tabUrl}
          visit={visit}
          page={page}
          focusMs={focusMs}
          shotUrl={shotUrl}
        />
      )}
    </main>
  );
}

export default App;
