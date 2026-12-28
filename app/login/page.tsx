"use client";

import { useEffect, useState } from "react";
import { createBrowserClient } from "@supabase/ssr";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Wordmark from "@/components/Wordmark";
import { cacheAccountTheme, showTheme, visibleTheme } from "@/lib/theme";
import { signedInPath } from "@/lib/signInReturn";
import { readSession } from "@/lib/authSession";
import { clearSignedOutMark } from "@/lib/leaveAccount";

const RESERVED_USERNAMES = [
  "kingdavid",
  "admin",
  "system",
  "support",
  "bank",
  "deezchats",
  "socialtime",
  "social",
  "davidlambert",
  "lambert1992",
  "lambert",
  "administrator",
  "deezchatsadmin",
  "socialtimeadmin",
  "superadmin",
  "superuser",
  "root",
  "officialsocial",
  "deezchatssupport",
  "officialdeezchats",
  "socialtimesupport"
];

function EyeButton({ shown, onClick }: { shown: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-300 hover:text-white focus:outline-none cursor-pointer"
    >
      {shown ? (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.45 10.45 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.523 10.523 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
        </svg>
      ) : (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
        </svg>
      )}
    </button>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const supabase = createBrowserClient(
    "https://bucijzexpxsuxvsnwwyu.supabase.co",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2lqemV4cHhzdXh2c253d3l1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODg5MzM2NjAsImV4cCI6MjEwNDUwOTY2MH0.Gr34yXf6UDlZq54nEKZAvaUCnfXla26LoVSH3YY5u1M"
  );

  useEffect(() => {
    showTheme("gold");
  }, []);

  const [view, setView] = useState<"SIGNIN" | "SIGNUP">("SIGNIN");

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("join") === "1") setView("SIGNUP");
  }, []);
  const [loginStep, setLoginStep] = useState<"CREDENTIALS" | "PIN_VERIFY">("CREDENTIALS");
  const [tempUserId, setTempUserId] = useState<string | null>(null);
  const [pendingTheme, setPendingTheme] = useState<{ username: string; theme: string; balanceCents: number } | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [pin, setPin] = useState("");
  const [showPin, setShowPin] = useState(false);
  const [username, setUsername] = useState("");

  const [error, setError] = useState("");
  const [usernameError, setUsernameError] = useState("");
  const [emailError, setEmailError] = useState("");
  const [pinError, setPinError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [loading, setLoading] = useState(false);

  const resetFormState = () => {
    setError("");
    setEmail("");
    setPassword("");
    setPin("");
    setUsername("");
    setUsernameError("");
    setEmailError("");
    setPinError("");
    setPasswordError("");
    setLoginStep("CREDENTIALS");
    setTempUserId(null);
  };

  const checkEmail = async (currentVal?: string) => {
    const val = (currentVal !== undefined ? currentVal : email).trim();
    if (!val) {
      setEmailError(view === "SIGNUP" ? "Email is required." : "Email or username is required.");
      return;
    }

    if (view === "SIGNUP" && !val.includes("@")) {
      setEmailError("Must contain @");
      return;
    }

    if (view === "SIGNUP") {
      const cleanEmail = val.toLowerCase();
      const { data: conflict } = await supabase.rpc("deez_signup_conflict", { p_email: cleanEmail });
      setEmailError(conflict === "email" ? "Already registered." : "");
    } else {
      setEmailError("");
    }
  };

  const checkPassword = (value: string) => {
    setPasswordError(value.trim() ? "" : "Password is required.");
  };

  const checkPinValue = (value: string) => {
    const pinRegex = /\D/;
    if (!value) {
      setPinError("PIN is required.");
    } else if (pinRegex.test(value)) {
      setPinError("Digits only required.");
    } else if (value.length !== 6) {
      setPinError("Must be exactly 6 digits.");
    } else {
      setPinError("");
    }
  };

  const checkUsernameAvailability = async (currentVal?: string) => {
    const cleanUser = (currentVal !== undefined ? currentVal : username).trim().toLowerCase();
    if (!cleanUser) {
      setUsernameError("Username is required.");
      return;
    }

    if (cleanUser.length < 5 || cleanUser.length > 20) {
      setUsernameError("Must be 5–20 characters.");
      return;
    }

    if (!/^[a-zA-Z0-9]+$/.test(cleanUser)) {
      setUsernameError("Letters and numbers only.");
      return;
    }

    if (RESERVED_USERNAMES.includes(cleanUser)) {
      setUsernameError("Username is reserved.");
      return;
    }

    const { data: existingUsername } = await supabase
      .from("profiles")
      .select("id")
      .ilike("username", cleanUser)
      .maybeSingle();

    setUsernameError(existingUsername ? "Already taken." : "");
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    if (view === "SIGNUP") {
      const cleanUser = username.trim().toLowerCase();
      const cleanEmail = email.trim().toLowerCase();

      if (!cleanUser || !cleanEmail || !password.trim() || !pin.trim()) {
        setError("Please fill out your username, email, password, and PIN.");
        setLoading(false);
        return;
      }

      if (!cleanEmail.includes("@")) {
        setError("Email address must contain an '@' symbol.");
        setEmailError("Must contain @");
        setLoading(false);
        return;
      }

      if (/\D/.test(pin) || pin.length !== 6) {
        setError("Security 2FA PIN must be exactly 6 digits (numbers only).");
        setPinError("Must be 6 digits.");
        setLoading(false);
        return;
      }

      if (cleanUser.length < 5 || cleanUser.length > 20) {
        setError("Username must be between 5 and 20 characters long.");
        setUsernameError("Must be 5–20 characters.");
        setLoading(false);
        return;
      }

      if (!/^[a-zA-Z0-9]+$/.test(cleanUser)) {
        setError("Username can only contain letters and numbers (no spaces or special characters).");
        setUsernameError("Letters and numbers only.");
        setLoading(false);
        return;
      }

      if (RESERVED_USERNAMES.includes(cleanUser)) {
        setError("The username is reserved and cannot be registered.");
        setUsernameError("Reserved username.");
        setLoading(false);
        return;
      }

      const { data: existingUsername } = await supabase
        .from("profiles")
        .select("id")
        .ilike("username", cleanUser)
        .maybeSingle();

      if (existingUsername) {
        setError("This username (Payment ID) is already in use. Please choose another.");
        setUsernameError("Already taken.");
        setLoading(false);
        return;
      }

      const { data: conflict } = await supabase.rpc("deez_signup_conflict", { p_email: cleanEmail });
      if (conflict === "email") {
        setError("This email address is already registered.");
        setEmailError("Already registered.");
        setLoading(false);
        return;
      }

      const { data: authData, error: authError } = await supabase.auth.signUp({
        email: cleanEmail,
        password: password.trim()
      });

      if (authError) {
        setError(authError.message);
        setLoading(false);
        return;
      }

      if (authData.user) {
        const { data: newProfile, error: insertError } = await supabase.from("profiles").upsert({
          user_id: authData.user.id,
          username: username.trim(),
          first_name: "",
          last_name: "",
          balance_cents: 0,
          is_approved: true,
          accumulated_session_seconds: 0
        }).select("id").single();

        let profileError = insertError;
        if (!profileError && newProfile) {
          const { error: privateError } = await supabase.from("profile_private").upsert({
            profile_id: newProfile.id,
            user_id: authData.user.id,
            email: cleanEmail,
            pin: pin.trim()
          });
          profileError = privateError;
        }

        if (profileError) {
          setError("Registration failed: " + profileError.message);
        } else {
          const newSessionId = `SESSION-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

          await supabase
            .from("profiles")
            .update({ active_session_id: newSessionId })
            .eq("user_id", authData.user.id);

          sessionStorage.setItem("deezchats_active_token", newSessionId);
          clearSignedOutMark();
          cacheAccountTheme(username.trim(), "gold");
          showTheme("gold");

          const kept = await readSession(supabase);
          if (!kept) {
            setError("The account was created, but sign-in did not stay saved. Please sign in.");
            setView("SIGNIN");
            setLoading(false);
            return;
          }

          router.push("/profile");
          router.refresh();
        }
      }
    } else if (view === "SIGNIN") {
      if (loginStep === "CREDENTIALS") {
        let loginIdentifier = email.trim();
        let targetEmail = loginIdentifier;

        if (!loginIdentifier.includes("@")) {
          const { data: foundEmail, error: lookupError } = await supabase.rpc("deez_login_email", {
            p_username: loginIdentifier
          });

          if (lookupError || !foundEmail) {
            setError("No account found with this username or email.");
            setLoading(false);
            return;
          }
          targetEmail = foundEmail;
        }

        const { data, error } = await supabase.auth.signInWithPassword({
          email: targetEmail,
          password: password.trim()
        });

        if (error) {
          setError(error.message);
          setLoading(false);
          return;
        }

        const signedIn = data.session || (await readSession(supabase));
        if (!signedIn || !data.user) {
          setError("Sign-in did not stay saved. Please try again.");
          setLoading(false);
          return;
        }
        const { data: themeRow } = await supabase
          .from("profiles")
          .select("username, balance_cents, theme")
          .eq("user_id", data.user.id)
          .maybeSingle();
        if (themeRow?.theme) {
          cacheAccountTheme(themeRow.username, themeRow.theme);
          setPendingTheme({
            username: themeRow.username,
            theme: themeRow.theme,
            balanceCents: Number(themeRow.balance_cents) || 0,
          });
        } else {
          setPendingTheme(null);
        }
        clearSignedOutMark();
        setTempUserId(data.user.id);
        setLoginStep("PIN_VERIFY");
        setError("");
      } else if (loginStep === "PIN_VERIFY") {
        if (!tempUserId || pin.length !== 6) {
          setError("Please enter your valid 6-digit 2FA PIN.");
          setLoading(false);
          return;
        }

        const pinSession = await readSession(supabase);
        if (!pinSession) {
          setError("Sign-in did not stay saved. Please enter your email and password again.");
          setLoginStep("CREDENTIALS");
          setLoading(false);
          return;
        }

        const { data: isPinValid, error: rpcError } = await supabase.rpc("verify_user_pin", {
          entered_pin: pin.trim()
        });

        if (rpcError || !isPinValid) {
          setError("Incorrect 2FA PIN. Access denied.");
          setLoading(false);
          return;
        }

        const newSessionId = `SESSION-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

        const { error: updateError } = await supabase
          .from("profiles")
          .update({
            active_session_id: newSessionId
          })
          .eq("user_id", tempUserId);

        if (updateError) {
          setError("Session registration failed: " + updateError.message);
          setLoading(false);
          return;
        }

        sessionStorage.setItem("deezchats_active_token", newSessionId);
        clearSignedOutMark();

        if (pendingTheme) {
          cacheAccountTheme(pendingTheme.username, pendingTheme.theme);
          showTheme(visibleTheme(pendingTheme.theme, pendingTheme.balanceCents));
        }

        const kept = await readSession(supabase);
        if (!kept) {
          setError("Sign-in did not stay saved. Please enter your email and password again.");
          setLoginStep("CREDENTIALS");
          setLoading(false);
          return;
        }

        router.push(signedInPath());
        router.refresh();
      }
    }
    setLoading(false);
  };

  const fieldClass = (hasError: boolean) =>
    `w-full border rounded p-2.5 text-xs text-white bg-zinc-700 focus:outline-none font-medium placeholder:text-zinc-400 ${
      hasError ? "border-scarlet bg-scarlet-950/30 focus:border-scarlet" : "border-zinc-500 focus:border-brand"
    }`;

  return (
    <div className="fixed inset-0 bg-black z-50 flex flex-col items-center justify-start pt-0 sm:pt-8 pb-8 px-2 sm:px-4 font-sans overflow-y-auto">
      <div className="bg-black md:bg-zinc-950 rounded-none sm:rounded-2xl shadow-2xl w-full max-w-xl p-4 sm:p-8 space-y-6 text-white mt-0 sm:my-auto">

        <div className="flex items-start justify-between pb-4">
          <div className="flex items-start gap-3">
            <div className="relative w-10 h-10 shrink-0">
              <Image src="/logo.png" alt="DeezChats logo" fill sizes="40px" className="object-contain" />
            </div>
            <div>
              <Wordmark className="text-lg font-black tracking-wider block" />
              <p className="text-[10px] text-white block italic mt-0.5">&quot;Spending time, together.&quot;</p>
            </div>
          </div>
          <div className="text-xs font-bold text-white tracking-wide shrink-0 pt-1">
            {loginStep === "PIN_VERIFY" ? "2FA VERIFICATION" : ""}
          </div>
        </div>

        <div className="flex border-b border-zinc-800">
          <button
            type="button"
            onClick={() => { resetFormState(); setView("SIGNIN"); }}
            className={`flex-1 py-6 text-xl font-black uppercase tracking-wider border-b-8 transition cursor-pointer text-center ${
              view === "SIGNIN" ? "border-brand text-brand" : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { resetFormState(); setView("SIGNUP"); }}
            className={`flex-1 py-6 text-xl font-black uppercase tracking-wider border-b-8 transition cursor-pointer text-center ${
              view === "SIGNUP" ? "border-brand text-brand" : "border-transparent text-zinc-400 hover:text-zinc-200"
            }`}
          >
            Register
          </button>
        </div>

        {error && (
          <div className="bg-scarlet-950/60 border border-scarlet-800 text-scarlet-bright text-xs p-3 rounded font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          {view === "SIGNUP" && (
            <div className="space-y-3 pt-2">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">Email Address</label>
                  {emailError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{emailError}</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={email}
                  placeholder="Enter your email address..."
                  onFocus={() => setEmailError("")}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    checkEmail(e.target.value);
                  }}
                  onBlur={() => checkEmail(email)}
                  className={fieldClass(Boolean(emailError))}
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">Username (Your Payment ID)</label>
                  {usernameError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{usernameError}</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  maxLength={20}
                  value={username}
                  placeholder="Create your Username..."
                  onFocus={() => setUsernameError("")}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    checkUsernameAvailability(e.target.value);
                  }}
                  onBlur={() => checkUsernameAvailability(username)}
                  className={fieldClass(Boolean(usernameError))}
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">Password</label>
                  {passwordError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{passwordError}</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    placeholder="Create your password..."
                    onFocus={() => setPasswordError("")}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (passwordError) setPasswordError("");
                    }}
                    onBlur={() => checkPassword(password)}
                    className={`${fieldClass(Boolean(passwordError))} pr-10`}
                  />
                  <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
                </div>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">2 Factor Authentication PIN (6 Digits)</label>
                  {pinError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{pinError}</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPin ? "text" : "password"}
                    required
                    maxLength={6}
                    value={pin}
                    placeholder="Create your pin number..."
                    onFocus={() => setPinError("")}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (pinError) setPinError("");
                    }}
                    onBlur={() => checkPinValue(pin)}
                    className={`${fieldClass(Boolean(pinError))} pr-10`}
                  />
                  <EyeButton shown={showPin} onClick={() => setShowPin(!showPin)} />
                </div>
              </div>

            </div>
          )}

          {view === "SIGNIN" && loginStep === "PIN_VERIFY" ? (
            <div className="space-y-4 pt-2">
              <div className="bg-zinc-900 border border-zinc-700 text-amber-300 text-xs p-3 rounded font-medium">
                Please enter your 6-digit security PIN to complete authentication.
              </div>
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">6-Digit Security PIN</label>
                  {pinError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{pinError}</span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPin ? "text" : "password"}
                    required
                    maxLength={6}
                    value={pin}
                    onChange={(e) => {
                      setPin(e.target.value);
                      if (pinError) setPinError("");
                    }}
                    onBlur={() => checkPinValue(pin)}
                    className="w-full border border-zinc-500 bg-zinc-700 rounded p-3 pr-10 text-center text-white text-lg tracking-widest font-mono focus:outline-none focus:border-brand"
                  />
                  <EyeButton shown={showPin} onClick={() => setShowPin(!showPin)} />
                </div>
              </div>
            </div>
          ) : view === "SIGNIN" && (
            <div className="space-y-4 pt-2">
              <div>
                <div className="flex justify-between items-center mb-1">
                  <label className="block text-[11px] font-bold text-gray-300 uppercase">Email Address / Username</label>
                  {emailError && (
                    <span className="text-[10px] font-bold text-scarlet-bright">{emailError}</span>
                  )}
                </div>
                <input
                  type="text"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError("");
                  }}
                  onBlur={() => {
                    checkEmail();
                  }}
                  className={`w-full border rounded p-3 text-xs text-white bg-zinc-700 focus:outline-none font-medium placeholder:text-zinc-400 ${
                    emailError ? "border-scarlet bg-scarlet-950/30 focus:border-scarlet" : "border-zinc-500 focus:border-brand"
                  }`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-300 uppercase mb-1">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-zinc-500 bg-zinc-700 rounded p-3 pr-10 text-xs text-white focus:outline-none font-medium placeholder:text-zinc-400 focus:border-brand"
                  />
                  <EyeButton shown={showPassword} onClick={() => setShowPassword(!showPassword)} />
                </div>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl text-xs font-bold bg-brand hover:bg-brand-hover disabled:opacity-50 text-gray-900 shadow-md transition cursor-pointer uppercase tracking-wider mt-2"
          >
            {loading ? "Processing..." : view === "SIGNUP" ? "Create Account" : loginStep === "PIN_VERIFY" ? "Complete Sign In" : "Sign In to Dashboard"}
          </button>
        </form>

      </div>
    </div>
  );
}
