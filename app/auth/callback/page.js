"use client";
// OAuth landing page.
//
// The backend redirects here with the JWT in the URL fragment (so it stays
// out of HTTP server logs and Referer headers). We parse it, persist the
// token in localStorage the same way the password login does, and bounce
// to the home page where the existing socket-init useEffect picks it up.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function OAuthCallback() {
  const router = useRouter();

  useEffect(() => {
    const hash = window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash;
    const params = new URLSearchParams(hash);
    const token = params.get("token");
    const refreshToken = params.get("refreshToken");
    const userId = params.get("userId");
    const username = params.get("username");

    if (token) {
      localStorage.setItem("token", token);
      if (refreshToken) localStorage.setItem("refreshToken", refreshToken);
      if (userId && username) {
        // Tiny user hint so the homepage can render before profile fetch resolves.
        localStorage.setItem("me", JSON.stringify({ id: Number(userId), username }));
      }
    }
    // Clear the fragment from the URL bar before navigating away.
    window.history.replaceState({}, "", "/auth/callback");
    router.replace("/");
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="text-gray-600 text-sm">Signing you in…</div>
    </div>
  );
}
