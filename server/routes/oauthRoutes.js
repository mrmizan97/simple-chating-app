import express from 'express';
import oauthController from '../controllers/oauthController.js';

const router = express.Router();

router.get('/providers', oauthController.providers);

router.get('/google', oauthController.startGoogle);
router.get('/google/callback', oauthController.googleCallback);

router.get('/github', oauthController.startGithub);
router.get('/github/callback', oauthController.githubCallback);

export default router;
