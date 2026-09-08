import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff, Layers3, LogOut, ShieldCheck } from "lucide-react";
import { clearDatabaseCache } from "@/lib/database-client";
import { roleLabels, type SessionUser } from "@/lib/permissions";
import { AuthContext } from "@/hooks/use-auth";
export function AuthProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user) return;
    const check = async () => {
      try {
        const response = await fetch("/api/auth", { cache: "no-store" });
        if (!response.ok) return;
        const state = await response.json();
        if (!state.user) window.dispatchEvent(new Event("session-expired"));
      } catch {
        /* Retry on the next check after a temporary connection failure. */
      }
    };
    const timer = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [user]);
  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        setConfigured(data.configured);
        setUser(data.user);
        setLoaded(true);
      })
      .catch(() => setError("Unable to connect to sign-in. Refresh to try again."));
    const signedOut = () => {
      clearDatabaseCache();
      setUser(null);
      setPassword("");
      setConfirm("");
      setConfigured(true);
    };
    window.addEventListener("session-expired", signedOut);
    const channel = new BroadcastChannel("neoteric-auth");
    channel.onmessage = (e) => {
      if (e.data === "logout") signedOut();
    };
    return () => {
      channel.close();
      window.removeEventListener("session-expired", signedOut);
    };
  }, []);
  const submit = async () => {
    if (busy) return;
    setError("");
    if (!configured && password !== confirm) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
        body: JSON.stringify({ action: configured ? "login" : "setup", username, password }),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status === 409) setConfigured(true);
        throw new Error(data.error);
      }
      setConfigured(true);
      setUser(data.user);
      setPassword("");
      setConfirm("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };
  const logout = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Neoteric-Request": "1" },
        body: JSON.stringify({ action: "logout" }),
      });
      if (!response.ok) throw new Error("Logout failed. Please try again.");
      clearDatabaseCache();
      setUser(null);
      setPassword("");
      setConfirm("");
      const channel = new BroadcastChannel("neoteric-auth");
      channel.postMessage("logout");
      channel.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to log out.");
    } finally {
      setBusy(false);
    }
  };
  if (user)
    return (
      <AuthContext.Provider value={user}>
        <div className="sticky top-0 z-50 flex min-h-12 flex-wrap items-center justify-end gap-3 border-b border-slate-200 bg-white px-5 py-2 text-xs text-slate-700">
          <span className="flex items-center gap-2">
            <ShieldCheck size={15} />
            {user.username} / {roleLabels[user.role]}
          </span>
          <button
            disabled={busy}
            onClick={logout}
            className="flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 font-bold hover:bg-slate-200 disabled:opacity-50"
          >
            <LogOut size={15} />
            {busy ? "Logging out…" : "Logout"}
          </button>
          {error && (
            <span role="alert" className="text-red-700">
              {error}
            </span>
          )}
        </div>
        <div key={`${user.id}:${user.role}:${user.companyId}`}>{children}</div>
      </AuthContext.Provider>
    );
  return (
    <main className="grid min-h-screen place-items-center bg-[#f5f7fb] px-5 py-10 text-[#172f50]">
      <section className="w-full max-w-md rounded-3xl border border-white bg-white p-7 shadow-xl sm:p-10">
        <div className="mb-8 flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-[#172f50] text-white">
            <Layers3 size={24} />
          </span>
          <span className="text-2xl font-extrabold">
            neoteric
            <span className="block text-[10px] uppercase tracking-[.2em] text-slate-500">
              Distribution suite
            </span>
          </span>
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight">
          {!loaded ? "Connecting…" : configured ? "Welcome back" : "Set up Super Admin"}
        </h1>
        <p className="mb-7 mt-3 text-sm leading-6 text-slate-500">
          {configured
            ? "Sign in to access your companies and workspaces."
            : "Choose your administrator credentials to manage companies and access the system."}
        </p>
        {error && (
          <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">
            {error}
          </p>
        )}
        {!loaded ? (
          <button onClick={() => location.reload()} className="font-bold underline">
            Retry connection
          </button>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-5"
          >
            <label className="block text-xs font-bold">
              Username
              <input
                name="username"
                autoComplete="username"
                autoFocus
                required
                minLength={3}
                maxLength={100}
                pattern="[a-zA-Z0-9_.@\-]+"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
              />
            </label>
            <label className="block text-xs font-bold" htmlFor="login-password">
              Password
            </label>
            <div className="flex rounded-xl border border-slate-200 bg-slate-50">
              <input
                id="login-password"
                name="password"
                autoComplete={configured ? "current-password" : "new-password"}
                required
                minLength={configured ? 1 : 12}
                maxLength={128}
                type={show ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-12 min-w-0 flex-1 rounded-xl bg-transparent px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => setShow(!show)}
                aria-label={show ? "Hide password" : "Show password"}
                className="px-4"
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {!configured && (
              <label className="block text-xs font-bold">
                Confirm password
                <input
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  type="password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  className="mt-2 h-12 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm"
                />
                <span className="mt-2 block font-normal text-slate-500">
                  Use at least 12 characters.
                </span>
              </label>
            )}
            <button
              disabled={busy}
              className="flex h-12 w-full items-center justify-between rounded-xl bg-[#172f50] px-5 text-sm font-bold text-white disabled:opacity-50"
            >
              {busy ? "Please wait…" : configured ? "Sign in" : "Create administrator & sign in"}
              <ArrowRight size={18} />
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
