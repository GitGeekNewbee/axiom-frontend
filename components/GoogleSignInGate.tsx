"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  type AuthUser,
  getGoogleClientId,
  signInWithGoogleCredential,
} from "../lib/auth";
import type { WorkspaceTheme } from "./notebook/theme";

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    auto_select?: boolean;
    cancel_on_tap_outside?: boolean;
    hosted_domain?: string;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      theme?: "outline" | "filled_blue" | "filled_black";
      size?: "large" | "medium" | "small";
      text?: "signin_with" | "signup_with" | "continue_with" | "signin";
      shape?: "rectangular" | "pill" | "circle" | "square";
      width?: number;
      logo_alignment?: "left" | "center";
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

interface GoogleSignInGateProps {
  onSignedIn: (user: AuthUser) => void;
  notice?: string | null;
  theme?: WorkspaceTheme;
  onCancel?: () => void;
}

const GSI_SCRIPT_SRC = "https://accounts.google.com/gsi/client";

export const GoogleSignInGate: React.FC<GoogleSignInGateProps> = ({
  onSignedIn,
  notice,
  theme = "light",
  onCancel,
}) => {
  const isSlate = theme === "slate";
  const clientId = getGoogleClientId();
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const onSignedInRef = useRef(onSignedIn);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const rememberMeRef = useRef<boolean>(true);

  const [scriptReady, setScriptReady] = useState<boolean>(false);
  const [scriptError, setScriptError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);

  useEffect(() => {
    onSignedInRef.current = onSignedIn;
  }, [onSignedIn]);

  useEffect(() => {
    rememberMeRef.current = rememberMe;
  }, [rememberMe]);

  useEffect(() => {
    if (!clientId) return;
    let cancelled = false;

    const initialiseButton = () => {
      if (cancelled) return;
      const gsi = window.google?.accounts?.id;
      const container = buttonContainerRef.current;
      if (!gsi || !container) {
        setScriptError(
          "Google Sign-In could not be initialised. Please refresh the page and try again."
        );
        return;
      }

      try {
        container.innerHTML = "";
        const availableWidth = Math.floor(container.clientWidth || 280);
        const buttonWidth = Math.max(220, Math.min(300, availableWidth));

        gsi.initialize({
          client_id: clientId,
          hosted_domain: "harvestschools.org.za",
          auto_select: false,
          cancel_on_tap_outside: true,
          callback: async (response: GoogleCredentialResponse) => {
            if (cancelled) return;
            const credential = response?.credential;
            if (!credential) {
              setAuthError(
                "No Google credential was returned. Please try signing in again."
              );
              return;
            }
            setAuthError(null);
            setIsSigningIn(true);
            try {
              const user = await signInWithGoogleCredential(
                credential,
                rememberMeRef.current
              );
              if (!cancelled) {
                onSignedInRef.current(user);
              }
            } catch (err) {
              if (!cancelled) {
                setAuthError(
                  err instanceof Error
                    ? err.message
                    : "Sign-in failed. Please use your @harvestschools.org.za Google account."
                );
              }
            } finally {
              if (!cancelled) {
                setIsSigningIn(false);
              }
            }
          },
        });

        gsi.renderButton(container, {
          theme: isSlate ? "filled_black" : "outline",
          size: "large",
          text: "signin_with",
          shape: "pill",
          width: buttonWidth,
          logo_alignment: "left",
        });

        setScriptReady(true);
        setScriptError(null);
      } catch {
        setScriptError(
          "Unable to render the Google Sign-In button. Please refresh and try again."
        );
      }
    };

    if (window.google?.accounts?.id) {
      initialiseButton();
      return () => {
        cancelled = true;
      };
    }

    let script = document.querySelector<HTMLScriptElement>(
      `script[src="${GSI_SCRIPT_SRC}"]`
    );

    const handleLoad = () => {
      initialiseButton();
    };
    const handleError = () => {
      if (!cancelled) {
        setScriptError(
          "Could not load Google Sign-In. Please check your internet connection and try again."
        );
      }
    };

    if (!script) {
      script = document.createElement("script");
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.addEventListener("load", handleLoad);
      script.addEventListener("error", handleError);
      document.head.appendChild(script);
    } else {
      script.addEventListener("load", handleLoad);
      script.addEventListener("error", handleError);
    }

    return () => {
      cancelled = true;
      script?.removeEventListener("load", handleLoad);
      script?.removeEventListener("error", handleError);
    };
  }, [clientId, isSlate]);

  return (
    <main
      className={`flex flex-1 items-center justify-center px-4 py-10 sm:py-16 ${
        isSlate
          ? "bg-slate-950 text-slate-100"
          : "bg-[#FAFAFA] text-slate-900"
      }`}
    >
      <section
        aria-labelledby="axiom-signin-heading"
        className={`w-full max-w-md min-w-0 rounded-2xl border p-5 sm:p-8 shadow-xs space-y-5 ${
          isSlate
            ? "border-slate-700 bg-slate-900 text-slate-100"
            : "border-slate-200 bg-white text-slate-900"
        }`}
      >
        <div className="space-y-2 text-center">
          <div className="inline-flex items-center justify-center rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            Harvest Combined School
          </div>
          <h1
            id="axiom-signin-heading"
            className={`text-xl sm:text-2xl font-bold tracking-tight ${
              isSlate ? "text-slate-100" : "text-slate-900"
            }`}
          >
            Axiom Mathematics Sign-In
          </h1>
          <p
            className={`text-sm leading-relaxed ${
              isSlate ? "text-slate-300" : "text-slate-600"
            }`}
          >
            Sign in with your{" "}
            <span className="font-semibold break-all">
              @harvestschools.org.za
            </span>{" "}
            Google account.
          </p>
        </div>

        {notice && (
          <div
            role="status"
            className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
              isSlate
                ? "border-amber-700/80 bg-amber-950/50 text-amber-200"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            {notice}
          </div>
        )}

        {!clientId ? (
          <div
            role="alert"
            className={`rounded-xl border p-4 text-xs leading-relaxed space-y-1.5 ${
              isSlate
                ? "border-amber-700/80 bg-amber-950/50 text-amber-200"
                : "border-amber-300 bg-amber-50 text-amber-900"
            }`}
          >
            <p className="font-bold">Google Sign-In Configuration Required</p>
            <p>
              <code className="rounded bg-black/10 px-1 py-0.5 font-mono text-[11px] break-all">
                NEXT_PUBLIC_GOOGLE_CLIENT_ID
              </code>{" "}
              is not configured for this environment. Please contact your
              Harvest Combined School administrator.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <label
              htmlFor="axiom-remember-me"
              className={`flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition cursor-pointer ${
                isSlate
                  ? "border-slate-700 bg-slate-800/60 hover:border-slate-600"
                  : "border-slate-200 bg-slate-50/80 hover:border-slate-300"
              }`}
            >
              <input
                id="axiom-remember-me"
                type="checkbox"
                checked={rememberMe}
                disabled={isSigningIn}
                aria-describedby="axiom-remember-me-note"
                onChange={(e) => {
                  const next = e.target.checked;
                  rememberMeRef.current = next;
                  setRememberMe(next);
                }}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600 cursor-pointer disabled:cursor-not-allowed"
              />
              <span className="min-w-0 flex-1 space-y-0.5">
                <span
                  className={`block text-xs font-semibold leading-snug ${
                    isSlate ? "text-slate-100" : "text-slate-800"
                  }`}
                >
                  Keep me signed in on this device
                </span>
                <span
                  id="axiom-remember-me-note"
                  className={`block text-[11px] leading-snug ${
                    isSlate ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Untick on a shared school computer.
                </span>
              </span>
            </label>

            <div className="flex min-h-[48px] w-full items-center justify-center">
              <div
                ref={buttonContainerRef}
                className="flex w-full max-w-[300px] items-center justify-center"
              />
            </div>

            {!scriptReady && !scriptError && (
              <p className="text-center text-xs text-slate-400" role="status">
                Loading Google Sign-In...
              </p>
            )}

            {isSigningIn && (
              <p
                className={`text-center text-xs font-medium ${
                  isSlate ? "text-indigo-300" : "text-indigo-700"
                }`}
                role="status"
              >
                Verifying your Harvest Combined School account...
              </p>
            )}

            {scriptError && (
              <div
                role="alert"
                className={`rounded-xl border p-3.5 text-xs leading-relaxed ${
                  isSlate
                    ? "border-red-800 bg-red-950/60 text-red-200"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                {scriptError}
              </div>
            )}

            {authError && (
              <div
                role="alert"
                className={`rounded-xl border p-3.5 text-xs leading-relaxed space-y-1 ${
                  isSlate
                    ? "border-red-800 bg-red-950/60 text-red-200"
                    : "border-red-200 bg-red-50 text-red-800"
                }`}
              >
                <p className="font-bold">Sign-In Restricted</p>
                <p>{authError}</p>
              </div>
            )}
          </div>
        )}

        <div
          className={`border-t pt-4 text-center text-[11px] leading-relaxed ${
            isSlate
              ? "border-slate-800 text-slate-400"
              : "border-slate-100 text-slate-500"
          }`}
        >
          Personal Google accounts (such as @gmail.com) are not permitted. Only
          authorised Harvest Combined School learners and educators may access
          this platform.
        </div>

        {onCancel && (
          <div className="text-center">
            <button
              type="button"
              onClick={onCancel}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                isSlate
                  ? "border-slate-700 text-slate-300 hover:bg-slate-800"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
            >
              Return to Local Workspace
            </button>
          </div>
        )}
      </section>
    </main>
  );
};

export default GoogleSignInGate;
