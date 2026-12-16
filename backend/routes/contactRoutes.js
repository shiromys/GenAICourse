import express from 'express';
import { handleContactForm } from '../controllers/contactController.js';
import { contactLimiter } from '../middleware/rateLimiter.js';

const router = express.Router();

/**
 * Contact Routes
 */

router.post('/', contactLimiter, handleContactForm);

export default router;
