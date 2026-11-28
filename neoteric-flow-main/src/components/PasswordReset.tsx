import { useFeedback } from "@/hooks/use-feedback";
import { useState } from "react";
export function PasswordReset({ token, close }: { token: string; close: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  useFeedback(error);
  const field = "min-h-12 w-full rounded-xl border bg-background px-3";
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-md space-y-5 rounded-2xl bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold">
          {token ? "Choose a new password" : "Forgot password"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {token
            ? "Use at least 12 characters. Existing sessions will be signed out."
            : "Enter your username. We'll email a link to the address saved on your account."}
        </p>
        {message && <p role="status">{message}</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
        {!message && (
          <form
            className="space-y-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (busy) return;
              if (token && password !== confirm) {
                setError("Passwords do not match.");
                return;
              }
              setBusy(true);
              setError("");
              try {
                const response = await fetch("/api/password-reset", {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
                  body: JSON.stringify(
                    token ? { action: "reset", token, password } : { action: "request", username },
                  ),
                  signal: AbortSignal.timeout(35000),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                setMessage(data.message);
                setPassword("");
                setConfirm("");
              } catch (e) {
                setError(e instanceof Error ? e.message : "Unable to reset password.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {token ? (
              <>
                <label className="block">
                  New password
                  <input
                    className={field}
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </label>
                <label className="block">
                  Confirm password
                  <input
                    className={field}
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <label className="block">
                Username
                <input
                  className={field}
                  autoComplete="username"
                  required
                  maxLength={100}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </label>
            )}
            <button
              disabled={busy}
              className="min-h-12 w-full rounded-xl bg-primary px-4 font-bold text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Please wait…" : token ? "Update password" : "Send reset link"}
            </button>
          </form>
        )}
        <button className="min-h-12 underline" onClick={close}>
          Back to sign in
        </button>
      </section>
    </main>
  );
}
