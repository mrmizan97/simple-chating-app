// Hand-rolled OAuth (Google + GitHub) without Passport.
//
// Why no Passport: it would bring in `passport`, two strategy packages, and
// `express-session` for a flow that's three HTTP calls per provider. The
// abstraction costs more than it saves at this size.
//
// Flow per provider:
//   1. /auth/<provider>          -> 302 to the provider authorize endpoint
//   2. provider redirects back to /auth/<provider>/callback?code=...
//   3. exchange code for an access token
//   4. fetch user profile, find-or-create local user, issue our JWT
//   5. redirect to CLIENT_URL with the JWT in the URL fragment so it never
//      hits server logs or referer headers

import crypto from 'crypto';
import { User } from '../models/User.js';
import authService from './authService.js';

const FIVE_MIN_MS = 5 * 60 * 1000;

class OAuthService {
  // Short-lived state tokens to defend against CSRF on the callback. Stored
  // in memory because they're valid for ~minutes; restart costs nothing.
  #stateStore = new Map();

  isGoogleEnabled() {
    return Boolean(
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_REDIRECT_URI,
    );
  }
  isGithubEnabled() {
    return Boolean(
      process.env.GITHUB_CLIENT_ID &&
      process.env.GITHUB_CLIENT_SECRET &&
      process.env.GITHUB_REDIRECT_URI,
    );
  }

  issueState() {
    const state = crypto.randomBytes(16).toString('hex');
    this.#stateStore.set(state, Date.now());
    // Periodic prune so the map doesn't grow forever.
    if (this.#stateStore.size > 1000) this.#pruneStates();
    return state;
  }
  consumeState(state) {
    const issuedAt = this.#stateStore.get(state);
    this.#stateStore.delete(state);
    if (!issuedAt) return false;
    return Date.now() - issuedAt < FIVE_MIN_MS;
  }
  #pruneStates() {
    const now = Date.now();
    for (const [k, t] of this.#stateStore) {
      if (now - t > FIVE_MIN_MS) this.#stateStore.delete(k);
    }
  }

  // ─── Google ────────────────────────────────────────────────────────────────
  googleAuthUrl(state) {
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', process.env.GOOGLE_CLIENT_ID);
    url.searchParams.set('redirect_uri', process.env.GOOGLE_REDIRECT_URI);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('access_type', 'offline');
    url.searchParams.set('prompt', 'consent');
    return url.toString();
  }

  async exchangeGoogleCode(code) {
    const body = new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: process.env.GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
    });
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!r.ok) throw new Error(`Google token exchange failed (${r.status})`);
    return r.json();
  }

  async fetchGoogleProfile(accessToken) {
    const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!r.ok) throw new Error('Failed to fetch Google profile');
    const p = await r.json();
    return {
      providerId: p.sub,
      email: p.email,
      username: (p.email || '').split('@')[0] || `g_${p.sub.slice(0, 8)}`,
      avatar: p.picture || null,
    };
  }

  // ─── GitHub ────────────────────────────────────────────────────────────────
  githubAuthUrl(state) {
    const url = new URL('https://github.com/login/oauth/authorize');
    url.searchParams.set('client_id', process.env.GITHUB_CLIENT_ID);
    url.searchParams.set('redirect_uri', process.env.GITHUB_REDIRECT_URI);
    url.searchParams.set('scope', 'read:user user:email');
    url.searchParams.set('state', state);
    return url.toString();
  }

  async exchangeGithubCode(code) {
    const r = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: new URLSearchParams({
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: process.env.GITHUB_REDIRECT_URI,
      }),
    });
    if (!r.ok) throw new Error(`GitHub token exchange failed (${r.status})`);
    return r.json();
  }

  async fetchGithubProfile(accessToken) {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'simple-chating-app',
    };
    const [profileRes, emailsRes] = await Promise.all([
      fetch('https://api.github.com/user', { headers }),
      fetch('https://api.github.com/user/emails', { headers }),
    ]);
    if (!profileRes.ok) throw new Error('Failed to fetch GitHub profile');
    const profile = await profileRes.json();
    // Primary email isn't always on /user (private email setting) — pull it
    // from /user/emails which respects the user:email scope.
    let email = profile.email;
    if (!email && emailsRes.ok) {
      const emails = await emailsRes.json();
      email = emails.find((e) => e.primary && e.verified)?.email
        || emails.find((e) => e.verified)?.email
        || null;
    }
    return {
      providerId: String(profile.id),
      email,
      username: profile.login || `gh_${profile.id}`,
      avatar: profile.avatar_url || null,
    };
  }

  // ─── Find-or-create ────────────────────────────────────────────────────────
  // First try (provider, providerId) — the durable key. Fall back to email
  // so existing local-auth users get linked instead of duplicated.
  async findOrCreateUser({ provider, providerId, email, username, avatar }) {
    let user = await User.findOne({ where: { provider, providerId } });
    if (user) return user;

    if (email) {
      user = await User.findOne({ where: { email } });
      if (user) {
        user.provider = provider;
        user.providerId = providerId;
        if (!user.avatar && avatar) user.avatar = avatar;
        await user.save();
        return user;
      }
    }

    // Username uniqueness: if the desired one is taken, suffix a short hash.
    let finalUsername = username;
    const collision = await User.findOne({ where: { username: finalUsername } });
    if (collision) finalUsername = `${username}_${providerId.slice(-4)}`;

    user = await User.create({
      username: finalUsername,
      email: email || `${provider}_${providerId}@noemail.local`,
      password: null,
      provider,
      providerId,
      avatar,
    });
    return user;
  }

  // Issue our app's JWTs for the resolved user.
  issueTokens(user) {
    const token = authService.generateToken(user);
    const refreshToken = authService.generateRefreshToken(user);
    return { token, refreshToken };
  }

  // Build the client-side redirect with token in the URL fragment so it
  // isn't logged in HTTP server access logs or Referer headers.
  successRedirectUrl({ token, refreshToken, user }) {
    const base = process.env.CLIENT_URL || 'http://localhost:3000';
    const params = new URLSearchParams({
      token,
      refreshToken,
      userId: String(user.id),
      username: user.username,
    });
    return `${base}/auth/callback#${params.toString()}`;
  }
}

export default new OAuthService();
