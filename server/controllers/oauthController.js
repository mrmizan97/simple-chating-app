// Google / GitHub OAuth controller. See oauthService.js for the flow.

import oauthService from '../services/oauthService.js';
import { errorResponse } from '../utils/response.js';

class OAuthController {
  // ─── Google ────────────────────────────────────────────────────────────────
  startGoogle = async (req, res) => {
    if (!oauthService.isGoogleEnabled()) {
      return errorResponse(res, 'Google OAuth not configured', 503);
    }
    const state = oauthService.issueState();
    return res.redirect(oauthService.googleAuthUrl(state));
  };

  googleCallback = async (req, res) => {
    try {
      const { code, state, error } = req.query;
      if (error) return errorResponse(res, `Google denied: ${error}`, 400);
      if (!code || !state) return errorResponse(res, 'Missing code or state', 400);
      if (!oauthService.consumeState(state)) {
        return errorResponse(res, 'Invalid or expired state (possible CSRF)', 400);
      }

      const tokenRes = await oauthService.exchangeGoogleCode(code);
      const profile = await oauthService.fetchGoogleProfile(tokenRes.access_token);
      const user = await oauthService.findOrCreateUser({
        provider: 'google',
        ...profile,
      });
      const { token, refreshToken } = oauthService.issueTokens(user);
      return res.redirect(oauthService.successRedirectUrl({ token, refreshToken, user }));
    } catch (err) {
      console.error('Google callback failed:', err);
      return errorResponse(res, err.message || 'Google login failed', 500);
    }
  };

  // ─── GitHub ────────────────────────────────────────────────────────────────
  startGithub = async (req, res) => {
    if (!oauthService.isGithubEnabled()) {
      return errorResponse(res, 'GitHub OAuth not configured', 503);
    }
    const state = oauthService.issueState();
    return res.redirect(oauthService.githubAuthUrl(state));
  };

  githubCallback = async (req, res) => {
    try {
      const { code, state, error } = req.query;
      if (error) return errorResponse(res, `GitHub denied: ${error}`, 400);
      if (!code || !state) return errorResponse(res, 'Missing code or state', 400);
      if (!oauthService.consumeState(state)) {
        return errorResponse(res, 'Invalid or expired state (possible CSRF)', 400);
      }

      const tokenRes = await oauthService.exchangeGithubCode(code);
      if (!tokenRes.access_token) {
        return errorResponse(res, tokenRes.error_description || 'No access token', 400);
      }
      const profile = await oauthService.fetchGithubProfile(tokenRes.access_token);
      const user = await oauthService.findOrCreateUser({
        provider: 'github',
        ...profile,
      });
      const { token, refreshToken } = oauthService.issueTokens(user);
      return res.redirect(oauthService.successRedirectUrl({ token, refreshToken, user }));
    } catch (err) {
      console.error('GitHub callback failed:', err);
      return errorResponse(res, err.message || 'GitHub login failed', 500);
    }
  };

  // Lets the client know which providers are wired up so the login UI
  // can hide buttons for providers without credentials.
  providers = (_req, res) => {
    res.json({
      google: oauthService.isGoogleEnabled(),
      github: oauthService.isGithubEnabled(),
    });
  };
}

export default new OAuthController();
