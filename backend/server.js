import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import analysisRoutes from './routes/analysisRoutes.js';
import discoveryRoutes from './routes/discoveryRoutes.js';
import briefRoutes from './routes/briefRoutes.js';
import ingestRoutes from './routes/ingestRoutes.js';
import mlRoutes from './routes/mlRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import { getConfiguredModel } from './services/geminiService.js';
import { getStorageMode } from './services/briefStoreService.js';
import { areMlModelsPresent } from './services/mlClassifierService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 5000;

// Trust first proxy when deployed behind Render / Railway / Vercel / Nginx
app.set('trust proxy', 1);

// Security headers (allow Google Fonts if serving frontend from same origin)
app.use(
  helmet({
    contentSecurityPolicy: false,
  })
);

// CORS configuration supporting single-host and separate frontend/backend hosting
const configuredOrigins = (process.env.FRONTEND_URL || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin(origin, callback) {
      // Allow same-origin, curl/health checks, or when FRONTEND_URL is not restricted
      if (!origin || configuredOrigins.length === 0 || configuredOrigins.includes('*')) {
        return callback(null, true);
      }
      if (configuredOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
  })
);

// JSON body size limit: allows saving full briefs on /api/briefs while keeping AI endpoints tight
app.use('/api/briefs', express.json({ limit: '256kb' }));
app.use(express.json({ limit: '32kb' }));

// Gentle rate limiting on AI endpoints
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests in a short time. Please pause a few seconds and try again.',
  },
});

app.use('/api', apiLimiter);

// Health check endpoint (never leaks secrets)
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    success: true,
    service: 'BriefReady API',
    status: 'ok',
    aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: getConfiguredModel(),
    mlClassifierReady: areMlModelsPresent(),
    storage: 'stateless by default (opt-in share links)',
    shareStorage: getStorageMode(),
  });
});

// Core REST API endpoints
app.use('/api/analyse', analysisRoutes);
app.use('/api/discovery', discoveryRoutes);
app.use('/api/briefs', briefRoutes);
app.use('/api/ingest', ingestRoutes);
app.use('/api/ml', mlRoutes);

// 404 handler for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    error: 'The requested API endpoint was not found.',
  });
});

// Serve built React frontend automatically when frontend/dist is present (single-host deployment)
const frontendDistDir = path.resolve(__dirname, '../frontend/dist');
const frontendIndexPath = path.join(frontendDistDir, 'index.html');

if (fs.existsSync(frontendIndexPath)) {
  app.use(express.static(frontendDistDir));
  app.get('*', (_req, res) => {
    res.sendFile(frontendIndexPath);
  });
}

// Centralized safe error handling
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`BriefReady server running on port ${PORT}`);
});

export default app;
