import { useFeedback } from "@/hooks/use-feedback";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Eye, EyeOff, Layers3, LogOut, ShieldCheck } from "lucide-react";
import { clearDatabaseCache } from "@/lib/database-client";
import { roleLabels, type SessionUser } from "@/lib/permissions";
import { AuthContext } from "@/hooks/use-auth";
import { PasswordReset } from "./PasswordReset";
import { authRequest, signIn, authChannel } from "@/lib/auth-client";
function AccountBar({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const update = () => document.documentElement.style.setProperty("--account-bar-height", `${bar.getBoundingClientRect().height}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      document.documentElement.style.removeProperty("--account-bar-height");
    };
  }, []);
  return <div ref={ref} className="sticky top-0 z-50 flex min-h-12 flex-wrap items-center justify-end gap-3 border-b border-slate-200 bg-white px-5 py-2 text-xs text-slate-700">{children}</div>;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loaded, setLoaded] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [locked, setLocked] = useState<{ username: string; until: number } | null>(null);
  const [clock, setClock] = useState(Date.now());
  useEffect(() => {
    if (!locked) return;
    const timer = window.setInterval(() => {
      const now = Date.now();
      setClock(now);
      if (now >= locked.until) {
        setLocked(null);
        setError("");
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [locked]);
  const remaining =
    locked?.username === username.trim().toLowerCase()
      ? Math.max(0, Math.ceil((locked.until - clock) / 1000))
      : 0;
  const [error, setError] = useState("");
  useFeedback(error);
  const [reset, setReset] = useState(false);
  const [resetToken, setResetToken] = useState("");
  useEffect(() => {
    const token = new URLSearchParams(window.location.hash.slice(1)).get("reset");
    if (token) {
      setResetToken(token);
      setReset(true);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);
  useEffect(() => {
    if (!user) return;
    const check = async () => {
      try {
        const state = await authRequest();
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
    authRequest()
      .then((data) => {
        setConfigured(data.configured ?? true);
        setUser(data.user ?? null);
        setLoaded(true);
      })
      .catch((error) =>
        setError(
          error instanceof Error
            ? error.message
            : "Unable to connect to sign-in. Refresh to try again.",
        ),
      );
    const signedOut = () => {
      clearDatabaseCache();
      setUser(null);
      setPassword("");
      setConfirm("");
      setConfigured(true);
    };
    window.addEventListener("session-expired", signedOut);
    const channel = authChannel();
    if (channel)
      channel.onmessage = (e) => {
        if (e.data === "logout") signedOut();
      };
    return () => {
      channel?.close();
      window.removeEventListener("session-expired", signedOut);
    };
  }, []);
  const submit = async (form: HTMLFormElement) => {
    if (busy) return;
    setError("");
    const fields = new FormData(form);
    const submittedUsername = String(fields.get("username") ?? "").trim();
    const submittedPassword = String(fields.get("password") ?? "");
    setUsername(submittedUsername);
    if (locked?.username === submittedUsername.toLowerCase() && Date.now() < locked.until) return;
    if (!configured && submittedPassword !== String(fields.get("confirm") ?? "")) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      const signedIn = await signIn({
        action: configured ? "login" : "setup",
        username: submittedUsername,
        password: submittedPassword,
      });
      setConfigured(true);
      clearDatabaseCache();
      setUser(signedIn);
      setPassword("");
      setConfirm("");
    } catch (e) {
      if (e && typeof e === "object" && "status" in e && e.status === 409) setConfigured(true);
      if (e && typeof e === "object" && "status" in e && e.status === 429) {
        const now = Date.now();
        setClock(now);
        setLocked({
          username: submittedUsername.toLowerCase(),
          until: now + ("retryAfter" in e ? Number(e.retryAfter) || 900 : 900) * 1000,
        });
      }
      setError(e instanceof Error ? e.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  };
  const logout = async () => {
    setBusy(true);
    setError("");
    try {
      await authRequest({ action: "logout" });
      clearDatabaseCache();
      setUser(null);
      setPassword("");
      setConfirm("");
      const channel = authChannel();
      channel?.postMessage("logout");
      channel?.close();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to log out.");
    } finally {
      setBusy(false);
    }
  };
  if (reset)
    return (
      <PasswordReset
        token={resetToken}
        close={() => {
          setReset(false);
          setResetToken("");
        }}
      />
    );
  if (user)
    return (
      <AuthContext.Provider value={user}>
        <AccountBar>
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
        </AccountBar>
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
              void submit(e.currentTarget);
            }}
            className="space-y-5"
          >
            <label className="block text-xs font-bold">
              Username
              <input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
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
                  name="confirm"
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
              disabled={busy || remaining > 0}
              className="flex h-12 w-full items-center justify-between rounded-xl bg-[#172f50] px-5 text-sm font-bold text-white disabled:opacity-50"
            >
              {remaining > 0
                ? `Try again in ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`
                : busy
                  ? "Please wait…"
                  : configured
                    ? "Sign in"
                    : "Create administrator & sign in"}
              <ArrowRight size={18} />
            </button>
            {configured && (
              <button
                type="button"
                className="min-h-12 text-sm underline"
                onClick={() => setReset(true)}
              >
                Forgot password?
              </button>
            )}
          </form>
        )}
      </section>
    </main>
  );
}
