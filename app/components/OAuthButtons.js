"use client";
// OAuth provider buttons.
//
// We call /api/auth/oauth/providers once on mount so we only show buttons
// for providers the server actually has credentials for. Clicking a button
// does a full-page redirect to the provider — popup-based OAuth is hostile
// to mobile Safari and to corporate IdPs that block sub-origin pop-ups.

import { useEffect, useState } from "react";

export default function OAuthButtons({ apiUrl }) {
  const [providers, setProviders] = useState({ google: false, github: false });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`${apiUrl}/api/auth/oauth/providers`)
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setProviders(d); })
      .catch(() => { /* show nothing if check fails */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [apiUrl]);

  if (loading || (!providers.google && !providers.github)) return null;

  return (
    <>
      <div className="flex items-center gap-3 my-4">
        <div className="flex-1 h-px bg-gray-200" />
        <span className="text-xs text-gray-500 uppercase tracking-wider">or continue with</span>
        <div className="flex-1 h-px bg-gray-200" />
      </div>
      <div className="space-y-2">
        {providers.google && (
          <a
            href={`${apiUrl}/api/auth/oauth/google`}
            className="w-full flex items-center justify-center gap-3 border border-gray-300 hover:bg-gray-50 text-gray-700 py-3 rounded-xl font-medium transition"
            data-testid="oauth-google"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path fill="#EA4335" d="M12 5c1.6 0 3 .6 4.1 1.5l3-3C17.2 1.7 14.8.5 12 .5 7.4.5 3.4 3.1 1.4 6.9l3.5 2.7C5.9 6.7 8.7 5 12 5z" />
              <path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.7-.2-2.5H12v4.7h6.5c-.3 1.4-1.1 2.7-2.4 3.5l3.5 2.7c2-1.9 3.9-4.7 3.9-8.4z" />
              <path fill="#FBBC05" d="M4.9 14.3c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.4 7C.6 8.5.1 10.2.1 12s.5 3.5 1.3 5l3.5-2.7z" />
              <path fill="#34A853" d="M12 23.5c3.2 0 6-1.1 7.9-2.9l-3.5-2.7c-1 .7-2.3 1.1-4.4 1.1-3.3 0-6.1-1.7-7.1-4.1l-3.5 2.7C3.4 20.9 7.4 23.5 12 23.5z" />
            </svg>
            Continue with Google
          </a>
        )}
        {providers.github && (
          <a
            href={`${apiUrl}/api/auth/oauth/github`}
            className="w-full flex items-center justify-center gap-3 border border-gray-300 hover:bg-gray-900 hover:text-white text-gray-700 py-3 rounded-xl font-medium transition"
            data-testid="oauth-github"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 .5C5.4.5 0 5.9 0 12.5c0 5.3 3.4 9.8 8.2 11.4.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.5-1.4-1.3-1.7-1.3-1.7-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-5.9 0-1.3.5-2.4 1.2-3.3-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2 1-.3 2-.4 3-.4s2 .1 3 .4c2.3-1.5 3.3-1.2 3.3-1.2.7 1.7.2 2.9.1 3.2.8.9 1.2 2 1.2 3.3 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6C20.6 22.3 24 17.8 24 12.5 24 5.9 18.6.5 12 .5z" />
            </svg>
            Continue with GitHub
          </a>
        )}
      </div>
    </>
  );
}
