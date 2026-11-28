import { useFeedback } from "@/hooks/use-feedback";
import { useAuth } from "@/hooks/use-auth";
import { useEffect, useState, type ReactNode } from "react";
import { browserRecords, connectDatabase, importBrowserRecords } from "@/lib/database-client";
export function DatabaseProvider({ children }: { children: ReactNode }) {
  const user = useAuth();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  useFeedback(error);
  const [legacy, setLegacy] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    connectDatabase()
      .then((state) => {
        try {
          setLegacy(
            user.role === "super_admin" &&
              !state.browserImported &&
              Object.keys(browserRecords()).length > 0,
          );
        } catch {
          /* Browser backup may be unavailable; database remains usable. */
        }
        setReady(true);
      })
      .catch((e) =>
        setError(
          `You are signed in, but company records could not load. ${e instanceof Error ? e.message : "Please retry the connection."}`,
        ),
      );
  }, [user.role]);
  if (!ready)
    return (
      <main className="p-10">
        <h1 className="text-xl font-bold">Connecting to database</h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            <button onClick={() => location.reload()}>Retry connection</button>
          </>
        ) : (
          <p>Loading company records…</p>
        )}
      </main>
    );
  return (
    <>
      {legacy && (
        <div className="border-b bg-card p-3 text-sm">
          Existing browser records were found. Import creates separate companies and keeps the
          originals in this browser.{" "}
          <button
            disabled={busy}
            className="ml-3 font-bold underline"
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                await importBrowserRecords();
                location.reload();
              } catch (e) {
                setError(e instanceof Error ? e.message : "Import failed");
                setBusy(false);
              }
            }}
          >
            {busy ? "Importing…" : "Import browser records"}
          </button>
          <button className="ml-3 underline" onClick={() => setLegacy(false)}>
            Later
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {children}
    </>
  );
}
