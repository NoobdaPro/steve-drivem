"use client";

import { signIn } from "next-auth/react";
import { useState } from "react";
import { useSearchParams } from "next/navigation";

const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied:
    "Only the configured admin Google account can sign in to this dashboard.",
  OAuthSignin: "Google sign-in could not be started. Try again in a moment.",
  OAuthCallback:
    "Google sign-in did not complete cleanly. Please try signing in again.",
  Callback:
    "Authentication completed, but the app could not finish the session.",
  Default: "Sign-in failed. Please try again.",
};

export function SignInCard() {
  const searchParams = useSearchParams();
  const [isSigningIn, setIsSigningIn] = useState(false);
  const errorCode = searchParams.get("error");
  const errorMessage = errorCode
    ? ERROR_MESSAGES[errorCode] ?? ERROR_MESSAGES.Default
    : null;

  async function handleSignIn() {
    setIsSigningIn(true);

    try {
      await signIn("google", { callbackUrl: "/dashboard" });
    } finally {
      setIsSigningIn(false);
    }
  }

  return (
    <section className="hero-card panel">
      <div className="hero-copy">
        <p className="eyebrow">Drive Harbor</p>
        <h1>Personal Google Drive file manager for one admin.</h1>
        <p className="lede">
          Upload into your own Drive folder, switch public download links on or
          off, and keep large file traffic away from Vercel functions.
        </p>

        {errorMessage ? (
          <p className="banner banner-error" aria-live="polite">
            {errorMessage}
          </p>
        ) : null}

        <div className="hero-actions">
          <button
            className="button-primary"
            type="button"
            onClick={handleSignIn}
            disabled={isSigningIn}
          >
            {isSigningIn ? "Redirecting..." : "Sign in with Google"}
          </button>
          <p className="helper-text">
            Only the configured admin Google account can access the dashboard.
          </p>
        </div>
      </div>

      <div className="hero-aside">
        <article className="info-card">
          <span className="info-kicker">Upload path</span>
          <strong>Browser to Google Drive</strong>
          <p>
            The app creates a resumable upload session, then your browser sends
            file bytes directly to Google.
          </p>
        </article>

        <article className="info-card">
          <span className="info-kicker">Sharing</span>
          <strong>Public links on demand</strong>
          <p>
            Links use Google Drive&apos;s <span className="mono">anyone</span>{" "}
            reader permission and can be revoked at any time.
          </p>
        </article>

        <article className="info-card">
          <span className="info-kicker">Safety</span>
          <strong>Folder-scoped operations</strong>
          <p>
            Upload, list, sharing, and trash actions are limited to one Drive
            folder configured in environment variables.
          </p>
        </article>
      </div>
    </section>
  );
}
