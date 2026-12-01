import { useState } from "react";
import { supabase, supabaseConfigured } from "../../lib/supabase";

export function LoginView() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase) {
      setMessage("Supabase is not configured.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) setMessage(error.message);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) setMessage(error.message);
        else if (!data.session) {
          setMessage("Check your inbox to confirm your email, then sign in.");
          setMode("signin");
        }
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sign in failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-logo">TaskTick</div>
      <div className="muted">Track work in one tap. Share summaries with your manager.</div>

      {!supabaseConfigured && (
        <div className="error">Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY.</div>
      )}

      <form className="card auth-card" onSubmit={submit}>
        <div className="seg">
          <button
            type="button"
            className={mode === "signin" ? "on" : ""}
            onClick={() => setMode("signin")}
          >
            Sign in
          </button>
          <button
            type="button"
            className={mode === "signup" ? "on" : ""}
            onClick={() => setMode("signup")}
          >
            Create account
          </button>
        </div>

        <div className="field">
          <label>Email</label>
          <input
            className="input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label>Password</label>
          <input
            className="input"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={6}
          />
        </div>

        {message && <div className="error">{message}</div>}

        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "Working…" : mode === "signin" ? "Sign in" : "Create account"}
        </button>
      </form>

      <div className="muted small">
        Same account on iPhone and Mac sees the same entries.
      </div>
    </div>
  );
}
