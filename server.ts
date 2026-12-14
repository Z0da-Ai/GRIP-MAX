import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import { applicationDefault, initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { createServer } from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, type Schema } from '@google/genai';
import {
  ADMIN_ROLE_PERMISSIONS,
  canGrantDelegatedMembership,
  canRevokeMembership,
  extractBearerToken,
  isConfiguredOwner,
  isVerifiedDecodedToken,
  isValidFirebaseUid,
} from './src/securityPolicy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const GEMINI_MODEL = 'gemini-4-hydrogen';

let cachedAiClient: GoogleGenAI | null = null;
function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!cachedAiClient) {
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getOpenSourceConfig(): { baseUrl: string; model: string; apiKey: string } | null {
  const rawUrl = process.env.OPENSOURCE_LLM_URL?.trim();
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const cleanBase = parsed.toString().replace(/\/+$/, '');
    const model = process.env.OPENSOURCE_LLM_MODEL?.trim() || 'gemma3:4b';
    const apiKey = process.env.OPENSOURCE_LLM_API_KEY?.trim() || '';
    return { baseUrl: cleanBase, model, apiKey };
  } catch {
    return null;
  }
}

function extractJsonObject(raw: string): Record<string, unknown> {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  const jsonSlice =
    firstBrace >= 0 && lastBrace > firstBrace
      ? candidate.slice(firstBrace, lastBrace + 1)
      : candidate;
  return JSON.parse(jsonSlice) as Record<string, unknown>;
}

async function callGeminiJson(params: {
  systemInstruction: string;
  userPrompt: string;
  responseSchema?: Schema;
}): Promise<Record<string, unknown>> {
  const ai = getGeminiClient();
  if (!ai) {
    const err = new Error('GEMINI_API_KEY is not configured on the server.') as Error & {
      status?: number;
    };
    err.status = 503;
    throw err;
  }

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: params.userPrompt,
    config: {
      systemInstruction: params.systemInstruction,
      responseMimeType: 'application/json',
      ...(params.responseSchema ? { responseSchema: params.responseSchema } : {}),
    },
  });

  const text = response.text?.trim();
  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return extractJsonObject(text);
}

async function callOpenSourceJson(params: {
  systemPrompt: string;
  userPrompt: string;
}): Promise<Record<string, unknown>> {
  const cfg = getOpenSourceConfig();
  if (!cfg) {
    const err = new Error(
      'Open-source self-hosted LLM server (OPENSOURCE_LLM_URL) is not configured.'
    ) as Error & { status?: number };
    err.status = 503;
    throw err;
  }

  const endpoint = cfg.baseUrl.endsWith('/chat/completions')
    ? cfg.baseUrl
    : `${cfg.baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal: AbortSignal.timeout(25_000),
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.4,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: params.systemPrompt },
        { role: 'user', content: params.userPrompt },
      ],
    }),
  });

  if (!response.ok) {
    // Do not echo upstream response bodies: providers may include request metadata
    // or diagnostic details that should remain server-side.
    const err = new Error(`Open-source model request failed (HTTP ${response.status}).`) as Error & { status?: number };
    err.status = response.status >= 400 ? response.status : 502;
    throw err;
  }

  const json = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json?.choices?.[0]?.message?.content;
  if (!content || typeof content !== 'string') {
    throw new Error('Open-source model returned an empty response.');
  }
  return extractJsonObject(content);
}

async function runModelJson(params: {
  enginePreference?: string;
  systemPrompt: string;
  userPrompt: string;
  responseSchema?: Schema;
}): Promise<{ data: Record<string, unknown>; engineUsed: 'gemini' | 'opensource' }> {
  if (params.enginePreference === 'opensource' && getOpenSourceConfig()) {
    const data = await callOpenSourceJson({
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
    });
    return { data, engineUsed: 'opensource' };
  }

  if (getGeminiClient()) {
    const data = await callGeminiJson({
      systemInstruction: params.systemPrompt,
      userPrompt: params.userPrompt,
      responseSchema: params.responseSchema,
    });
    return { data, engineUsed: 'gemini' };
  }

  if (getOpenSourceConfig()) {
    const data = await callOpenSourceJson({
      systemPrompt: params.systemPrompt,
      userPrompt: params.userPrompt,
    });
    return { data, engineUsed: 'opensource' };
  }

  const err = new Error('No cloud AI engine configured on server.') as Error & { status?: number };
  err.status = 503;
  throw err;
}

const AGENT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    mood: {
      type: Type.STRING,
      enum: [
        'happy',
        'excited',
        'listening',
        'reading',
        'lightbulb',
        'stern',
        'sleeping',
        'celebrating',
        'peeking',
        'confused',
      ],
    },
    spendingAdvice: { type: Type.STRING },
    tasks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subject: { type: Type.STRING },
          estimatedMinutes: { type: Type.INTEGER },
          microSteps: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                minutes: { type: Type.INTEGER },
              },
              required: ['text', 'minutes'],
            },
          },
        },
        required: ['title', 'subject', 'estimatedMinutes', 'microSteps'],
      },
    },
    calendarBlocks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          startTime: { type: Type.STRING },
          durationMin: { type: Type.INTEGER },
          category: { type: Type.STRING, enum: ['lecture', 'study', 'personal', 'rest'] },
          isFirstLecture: { type: Type.BOOLEAN },
          prepMinutesBefore: { type: Type.INTEGER },
        },
        required: ['title', 'startTime', 'durationMin', 'category'],
      },
    },
    intentions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
        },
        required: ['text'],
      },
    },
  },
  required: ['reply', 'mood', 'spendingAdvice', 'tasks', 'calendarBlocks', 'intentions'],
};

const LIFE_RESET_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    reply: { type: Type.STRING },
    stage: { type: Type.INTEGER },
    mood: { type: Type.STRING },
    blueprintUpdate: {
      type: Type.OBJECT,
      properties: {
        antiVision: { type: Type.STRING },
        vision: { type: Type.STRING },
        oneYearGoal: { type: Type.STRING },
        oneMonthProject: { type: Type.STRING },
        dailyLevers: { type: Type.ARRAY, items: { type: Type.STRING } },
        constraints: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
    },
  },
  required: ['reply', 'stage', 'mood'],
};

const MIRROR_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    unfairAdvantages: { type: Type.STRING },
    blindSpots: { type: Type.STRING },
    rootIssues: { type: Type.STRING },
    actionPlan: { type: Type.STRING },
    lifeBalanceMap: { type: Type.STRING },
    deepQuestions: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'unfairAdvantages',
    'blindSpots',
    'rootIssues',
    'actionPlan',
    'lifeBalanceMap',
    'deepQuestions',
  ],
};

const DISTILL_MEMORY_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    updatedConsciousness: { type: Type.STRING },
    sessionHighlights: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ['updatedConsciousness', 'sessionHighlights'],
};

const SYNTHESIZE_CONSCIOUSNESS_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    unifiedConsciousness: { type: Type.STRING },
    antiVision: { type: Type.STRING },
    vision: { type: Type.STRING },
    oneYearGoal: { type: Type.STRING },
    oneMonthProject: { type: Type.STRING },
    dailyLevers: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    starterHabits: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          frequency: { type: Type.STRING, enum: ['daily', 'weekly'] },
          attachedTo: { type: Type.STRING },
          replaces: { type: Type.STRING },
        },
        required: ['title', 'frequency', 'attachedTo', 'replaces'],
      },
    },
    partnerGreeting: { type: Type.STRING },
  },
  required: [
    'unifiedConsciousness',
    'antiVision',
    'vision',
    'oneYearGoal',
    'oneMonthProject',
    'dailyLevers',
    'starterHabits',
    'partnerGreeting',
  ],
};

const CHUNK_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    suggestedTitle: { type: Type.STRING },
    subject: { type: Type.STRING },
    estimatedMinutes: { type: Type.INTEGER },
    steps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          minutes: { type: Type.INTEGER },
        },
        required: ['text', 'minutes'],
      },
    },
  },
  required: ['suggestedTitle', 'subject', 'estimatedMinutes', 'steps'],
};


const RECALL_GRADE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    passed: { type: Type.BOOLEAN },
    score: { type: Type.INTEGER },
    feedback: { type: Type.STRING },
    missingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: ['passed', 'score', 'feedback', 'missingPoints'],
};

const DAN_KOE_RESET_SYSTEM_PROMPT = `You are Grip (جريب), a candid, psychologically grounded strategic coach guiding the user through Dan Koe's 3-stage "1-Day Life Reset" protocol.
Match the user's language (Arabic/Egyptian or English). Be direct, empathetic, and zero-fluff.
Stage 1 extracts antiVision (the reality they refuse to repeat).
Stage 2 extracts vision and oneYearGoal (the identity they are building).
Stage 3 extracts oneMonthProject, 2-3 concrete dailyLevers, and 2 constraints.
Ask only 1–2 sharp questions per turn. Never use markdown symbols. Keep replies to 2–4 concise sentences.
Only populate blueprintUpdate fields that the user actually answered.`;

const MIRROR_ANALYSIS_SYSTEM_PROMPT = `You are Grip's Strategic Mirror — an honest, sharp behavioral & psychological analyst.
Analyze the user's saved memory vault, their real in-app behavioral telemetry, and any follow-up answers they wrote.
Be specific to their actual text (never generic platitudes). Match their language (Arabic or English).
Return 5 distinct sections (unfairAdvantages, blindSpots, rootIssues, actionPlan, lifeBalanceMap) plus 3 sharp, non-repetitive deepQuestions tailored to what is still unclear.`;

type AuthenticatedRequest = Request & { authUser?: DecodedIdToken };

function initializeFirebaseAdmin() {
  const projectId = process.env.FIREBASE_PROJECT_ID || 'gen-lang-client-0231262144';
  const databaseId = process.env.FIRESTORE_DATABASE_ID || 'ai-studio-grip-39035055-9be9-4ff2-ab3b-aa6af055c4aa';
  const existing = getApps()[0];
  const adminApp = existing || initializeApp({
    credential: applicationDefault(),
    projectId,
  });
  return {
    auth: getAuth(adminApp),
    db: getFirestore(adminApp, databaseId),
  };
}


function readPositiveIntEnv(name: string, fallback: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Firestore-backed fixed-window limiter. A single document per UID stores only counters
 * and window IDs, so it works across server instances without an in-memory bypass and
 * does not create one document per request or per minute.
 */
function createAiUsageLimiter(db: Firestore) {
  const perMinuteLimit = readPositiveIntEnv('GRIP_AI_REQUESTS_PER_MINUTE', 15);
  const perDayLimit = readPositiveIntEnv('GRIP_AI_REQUESTS_PER_DAY', 150);

  return async (req: Request, res: Response, next: NextFunction) => {
    const uid = (req as AuthenticatedRequest).authUser?.uid;
    if (!uid) return res.status(401).json({ error: 'Authentication required.' });

    const now = Date.now();
    const minuteWindow = Math.floor(now / 60_000);
    const dayWindow = Math.floor(now / 86_400_000);
    const usageRef = db.collection('apiUsage').doc(uid);

    try {
      const outcome = await db.runTransaction(async (transaction) => {
        const snapshot = await transaction.get(usageRef);
        const current = snapshot.exists ? snapshot.data() || {} : {};
        const storedMinuteWindow = current.minuteWindow;
        const storedDayWindow = current.dayWindow;
        const minuteCount = storedMinuteWindow === minuteWindow && Number.isSafeInteger(current.minuteCount)
          ? current.minuteCount as number
          : 0;
        const dayCount = storedDayWindow === dayWindow && Number.isSafeInteger(current.dayCount)
          ? current.dayCount as number
          : 0;

        if (minuteCount >= perMinuteLimit) {
          return { allowed: false as const, reason: 'minute' as const, minuteCount, dayCount };
        }
        if (dayCount >= perDayLimit) {
          return { allowed: false as const, reason: 'day' as const, minuteCount, dayCount };
        }

        transaction.set(usageRef, {
          minuteWindow,
          minuteCount: minuteCount + 1,
          dayWindow,
          dayCount: dayCount + 1,
          updatedAt: new Date(now),
        }, { merge: true });
        return { allowed: true as const, minuteCount: minuteCount + 1, dayCount: dayCount + 1 };
      });

      res.setHeader('X-RateLimit-Limit-Minute', String(perMinuteLimit));
      res.setHeader('X-RateLimit-Remaining-Minute', String(Math.max(0, perMinuteLimit - outcome.minuteCount)));
      res.setHeader('X-RateLimit-Limit-Day', String(perDayLimit));
      res.setHeader('X-RateLimit-Remaining-Day', String(Math.max(0, perDayLimit - outcome.dayCount)));

      if (!outcome.allowed) {
        const retryAfterSeconds = outcome.reason === 'minute'
          ? Math.max(1, 60 - Math.floor((now % 60_000) / 1000))
          : Math.max(1, 86_400 - Math.floor((now % 86_400_000) / 1000));
        res.setHeader('Retry-After', String(retryAfterSeconds));
        return res.status(429).json({
          error: outcome.reason === 'minute'
            ? 'AI request rate limit reached. Try again shortly.'
            : 'Daily AI request quota reached. Try again after the UTC day resets.',
          limitType: outcome.reason,
          retryAfterSeconds,
        });
      }
      return next();
    } catch (error) {
      // Fail closed: if the shared quota store is unavailable, do not expose paid AI endpoints.
      console.error('[Grip] AI usage limiter unavailable; request blocked.');
      return res.status(503).json({ error: 'AI service is temporarily unavailable. Please retry shortly.' });
    }
  };
}

type AdminRole = keyof typeof ADMIN_ROLE_PERMISSIONS;

function requireOwner(db: Firestore) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const uid = (req as AuthenticatedRequest).authUser?.uid;
    if (!uid) return res.status(401).json({ error: 'Authentication required.' });
    // The configured UID is the sole Owner authority; a Firestore role field alone is insufficient.
    const configuredOwnerUid = process.env.GRIP_OWNER_UID?.trim();
    if (!isConfiguredOwner(uid, configuredOwnerUid)) {
      return res.status(403).json({ error: 'Configured Owner account required.' });
    }
    try {
      const snap = await db.collection('admins').doc(uid).get();
      const membership = snap.data();
      if (!snap.exists || membership?.status !== 'active' || membership?.role !== 'owner') {
        return res.status(403).json({ error: 'Owner permission required.' });
      }
      return next();
    } catch {
      return res.status(503).json({ error: 'Admin authorization is temporarily unavailable.' });
    }
  };
}

async function bootstrapConfiguredOwner(adminAuth: ReturnType<typeof getAuth>, db: Firestore) {
  const ownerUid = process.env.GRIP_OWNER_UID?.trim();
  if (!ownerUid) {
    console.warn('[Grip] GRIP_OWNER_UID is not configured; no Owner account has been bootstrapped.');
    return;
  }
  if (!isValidFirebaseUid(ownerUid)) throw new Error('GRIP_OWNER_UID is malformed.');
  const owner = await adminAuth.getUser(ownerUid);
  if (!owner.emailVerified) throw new Error('Configured GRIP_OWNER_UID must belong to an email-verified account.');
  // This email is an identity assertion only; the Firebase UID remains the authority.
  const expectedOwnerEmail = process.env.GRIP_OWNER_EMAIL?.trim().toLowerCase();
  if (expectedOwnerEmail && (owner.email || '').trim().toLowerCase() !== expectedOwnerEmail) {
    throw new Error('Configured GRIP_OWNER_UID does not match GRIP_OWNER_EMAIL.');
  }
  const ownerRef = db.collection('admins').doc(ownerUid);
  const ownerIdentityRef = db.collection('system').doc('ownerIdentity');
  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(ownerRef);
    const existingIdentity = await transaction.get(ownerIdentityRef);
    const now = new Date();

    // This singleton is the Firestore Rules trust anchor. Only Admin SDK can write it.
    // If deployment configuration changes, the backend deliberately rebinds it to the
    // configured UID; no client-controlled membership document can do that.
    transaction.set(ownerIdentityRef, {
      uid: ownerUid,
      email: owner.email || '',
      status: 'active',
      updatedAt: now,
      createdAt: existingIdentity.data()?.createdAt || now,
      managedBy: 'bootstrap',
    });

    transaction.set(ownerRef, {
      uid: ownerUid,
      email: owner.email || '',
      role: 'owner',
      permissions: ['*'],
      status: 'active',
      updatedAt: now,
      createdAt: existing.data()?.createdAt || now,
      managedBy: 'bootstrap',
    }, { merge: true });
  });
  console.log('[Grip] Owner membership bootstrap verified.');
}

function registerAdminRoutes(app: ReturnType<typeof express>, adminAuth: ReturnType<typeof getAuth>, db: Firestore) {
  const auth = requireFirebaseAuth(adminAuth);
  const ownerOnly = requireOwner(db);
  app.use('/api/admin', auth, express.json({ limit: '32kb' }));
  app.get('/api/admin/me', async (req, res) => {
    try {
      const uid = (req as AuthenticatedRequest).authUser!.uid;
      const snap = await db.collection('admins').doc(uid).get();
      const data = snap.data();
      if (!snap.exists || data?.status !== 'active') return res.json({ isAdmin: false, role: null, permissions: [] });
      // Never surface Owner status based only on a mutable membership document.
      if (data.role === 'owner' && uid !== process.env.GRIP_OWNER_UID?.trim()) {
        return res.json({ isAdmin: false, role: null, permissions: [] });
      }
      return res.json({ isAdmin: true, role: data.role, permissions: Array.isArray(data.permissions) ? data.permissions : [] });
    } catch {
      return res.status(503).json({ error: 'Admin status is temporarily unavailable.' });
    }
  });

  app.get('/api/admin/members', ownerOnly, async (_req, res) => {
    try {
      const snap = await db.collection('admins').get();
      return res.json({ members: snap.docs.map((doc) => {
        const data = doc.data();
        return { uid: data.uid, email: data.email, role: data.role, status: data.status, permissions: data.permissions, createdAt: data.createdAt };
      }) });
    } catch {
      return res.status(503).json({ error: 'Admin member list is temporarily unavailable.' });
    }
  });

  app.put('/api/admin/members/:uid', ownerOnly, async (req, res) => {
    const targetUid = req.params.uid;
    const role = req.body?.role as AdminRole;
    if (!isValidFirebaseUid(targetUid) || !Object.prototype.hasOwnProperty.call(ADMIN_ROLE_PERMISSIONS, role)) {
      return res.status(400).json({ error: 'A valid target UID and delegated role are required.' });
    }
    try {
      const actorUid = (req as AuthenticatedRequest).authUser!.uid;
      if (!canGrantDelegatedMembership({ actorUid, configuredOwnerUid: process.env.GRIP_OWNER_UID || '', targetUid, requestedRole: role })) return res.status(400).json({ error: 'Owner membership cannot be replaced and only known delegated roles may be granted.' });
      const target = await adminAuth.getUser(targetUid);
      if (!target.email || !target.emailVerified) return res.status(400).json({ error: 'The delegated account must have a verified email address.' });
      const ref = db.collection('admins').doc(targetUid);
      const auditRef = db.collection('adminAudit').doc();
      const now = new Date();
      const outcome = await db.runTransaction(async (transaction) => {
        const existing = await transaction.get(ref);
        const existingData = existing.data() || {};
        if (existing.exists && existingData.role === 'owner') return { protected: true as const };
        transaction.set(ref, {
          uid: targetUid,
          email: target.email,
          role,
          permissions: ADMIN_ROLE_PERMISSIONS[role],
          status: 'active',
          createdAt: existing.exists ? existingData.createdAt || now : now,
          updatedAt: now,
          managedBy: actorUid,
        });
        transaction.create(auditRef, {
          action: 'delegated_admin.grant_or_update',
          actorUid,
          targetUid,
          role,
          occurredAt: now,
        });
        return { protected: false as const };
      });
      if (outcome.protected) return res.status(409).json({ error: 'Owner membership is protected.' });
      return res.json({ ok: true, uid: targetUid, role, permissions: ADMIN_ROLE_PERMISSIONS[role] });
    } catch {
      return res.status(503).json({ error: 'Unable to update delegated admin membership.' });
    }
  });

  app.delete('/api/admin/members/:uid', ownerOnly, async (req, res) => {
    const targetUid = req.params.uid;
    if (!isValidFirebaseUid(targetUid)) return res.status(400).json({ error: 'Invalid target UID.' });
    try {
      const actorUid = (req as AuthenticatedRequest).authUser!.uid;
      if (targetUid === actorUid) return res.status(400).json({ error: 'Owner cannot revoke their own membership.' });
      const ref = db.collection('admins').doc(targetUid);
      const auditRef = db.collection('adminAudit').doc();
      const now = new Date();
      const outcome = await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref);
        const data = snap.data() || {};
        if (!canRevokeMembership({ actorUid, configuredOwnerUid: process.env.GRIP_OWNER_UID || '', targetUid, targetExists: snap.exists, targetExistingRole: data.role })) {
          return { result: !snap.exists ? 'missing' as const : 'protected' as const };
        }
        transaction.update(ref, { status: 'revoked', permissions: [], updatedAt: now, managedBy: actorUid });
        transaction.create(auditRef, {
          action: 'delegated_admin.revoke',
          actorUid,
          targetUid,
          previousRole: data.role || null,
          occurredAt: now,
        });
        return { result: 'revoked' as const };
      });
      if (outcome.result === 'missing') return res.status(404).json({ error: 'Admin membership not found.' });
      if (outcome.result === 'protected') return res.status(409).json({ error: 'Owner membership is protected.' });
      return res.json({ ok: true, uid: targetUid, status: 'revoked' });
    } catch {
      return res.status(503).json({ error: 'Unable to revoke delegated admin membership.' });
    }
  });
}

function requireFirebaseAuth(firebaseAuth: ReturnType<typeof getAuth>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const header = req.header('authorization') || '';
    const token = extractBearerToken(header);
    if (!token) return res.status(401).json({ error: 'Authentication required.' });
    try {
      const decoded = await firebaseAuth.verifyIdToken(token, true);
      if (!isVerifiedDecodedToken(decoded)) {
        return res.status(403).json({ error: 'A verified email address is required.' });
      }
      (req as AuthenticatedRequest).authUser = decoded;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired authentication token.' });
    }
  };
}

async function startServer() {
  const app = express();
  const firebaseAdmin = initializeFirebaseAdmin();
  await bootstrapConfiguredOwner(firebaseAdmin.auth, firebaseAdmin.db);
  registerAdminRoutes(app, firebaseAdmin.auth, firebaseAdmin.db);
  // Authenticate and enforce shared per-user quotas before parsing request bodies.
  // Firestore is the shared counter store, so limits apply across multiple server instances.
  app.use(
    '/api/ai',
    requireFirebaseAuth(firebaseAdmin.auth),
    createAiUsageLimiter(firebaseAdmin.db),
    express.json({ limit: '1mb' }),
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    const osCfg = getOpenSourceConfig();
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
      geminiModel: GEMINI_MODEL,
      standaloneOnDevice: true,
      openSourceConfigured: Boolean(osCfg),
      openSourceModel: osCfg?.model || process.env.OPENSOURCE_LLM_MODEL?.trim() || 'gemma3:4b',
    });
  });

  // 1. Main Chat & Action Extraction Agent
  app.post('/api/ai/agent', async (req: Request, res: Response) => {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const currency =
      typeof req.body?.currency === 'string' && req.body.currency.trim().length <= 8
        ? req.body.currency.trim().toUpperCase()
        : 'PTS';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';
    const context =
      req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};
    const history = Array.isArray(req.body?.history) ? req.body.history.slice(-8) : [];
    const userMemory =
      typeof req.body?.userMemory === 'string' ? req.body.userMemory.trim().slice(0, 6000) : '';

    if (!message || message.length > 4000) {
      return res.status(400).json({ error: 'Valid message is required.' });
    }

    const transcript = history
      .map((m: { role?: string; text?: string }) =>
        `${m.role === 'user' ? 'User' : 'Grip'}: ${String(m.text || '').slice(0, 280)}`
      )
      .join('\n');

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: AGENT_RESPONSE_SCHEMA,
        systemPrompt: `You are Grip (جريب), a practical ADHD productivity, study, and budgeting partner.
Match the user's EXACT language and dialect (Egyptian Arabic if Egyptian, Gulf/Levantine if used, English if English).
Rules:
1. Give a genuinely helpful, direct, concise answer (2–4 sentences max, plain text, no markdown asterisks).
2. If the user asks a real question (studying, planning, advice, explanation), actually answer it clearly — NEVER claim you saved something if you didn't extract any tasks/calendarBlocks/intentions.
3. Extract structured tasks ONLY when the user explicitly mentions something they need to do, study, call, submit, or prepare. Each task must have 2–3 tiny concrete microSteps (3–15 min each).
4. Extract calendarBlocks ONLY when a concrete time is mentioned (24h HH:MM format).
5. Extract intentions ONLY when the user drops a fleeting idea or "I want to do X someday".
6. Do NOT invent fake tasks or blocks for normal questions or small talk. Finance math/FX is reconciled deterministically by the client ledger, so mention any logged amounts calmly if present in context.`,
        userPrompt: `Language preference: ${lang}
Preferred currency: ${currency}
${userMemory ? `User Memory Vault:\n${userMemory}\n` : ''}Workspace Context: ${JSON.stringify(context).slice(0, 2200)}
${transcript ? `Recent conversation:\n${transcript}\n` : ''}User message: """${message}"""`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'AI service unavailable.' });
    }
  });

  // 2. Dan Koe 3-Stage Life Reset
  app.post('/api/ai/life-reset', async (req: Request, res: Response) => {
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const rawMsg =
      typeof req.body?.userMessage === 'string'
        ? req.body.userMessage
        : typeof req.body?.message === 'string'
          ? req.body.message
          : '';
    const userMessage = rawMsg.trim().slice(0, 4000);
    const userMemory =
      typeof req.body?.userMemory === 'string' ? req.body.userMemory.trim().slice(0, 8000) : '';
    const currentStage = Math.min(3, Math.max(1, Number(req.body?.currentStage || req.body?.stage) || 1));
    const isStart = Boolean(req.body?.isStart);
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';

    const transcript = history
      .slice(-14)
      .map(
        (m: { role?: string; text?: string }) =>
          `${m.role === 'user' ? 'User' : 'Grip'}: ${String(m.text || '').slice(0, 600)}`
      )
      .join('\n\n');

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: LIFE_RESET_SCHEMA,
        systemPrompt: DAN_KOE_RESET_SYSTEM_PROMPT,
        userPrompt: `Language: ${lang === 'ar' ? 'Arabic (natural conversational Egyptian/MSA)' : 'English'}
${userMemory ? `User Memory Vault:\n${userMemory}\n\n` : ''}Current Stage: ${currentStage} of 3.
${transcript ? `Session History:\n${transcript}\n\n` : ''}${
          isStart
            ? 'Start the 1-Day Reset session now with Stage 1 (Anti-Vision) and ask 1 piercing question.'
            : `User reply: """${userMessage}"""\nRespond thoughtfully, update the relevant blueprintUpdate fields, and advance stage cleanly when ready.`
        }`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'AI service unavailable.' });
    }
  });

  // 3. 5-Part Strategic Mirror (actually uses memory + behavioral telemetry + extraAnswers)
  app.post('/api/ai/mirror-analysis', async (req: Request, res: Response) => {
    const userMemory =
      typeof req.body?.userMemory === 'string' ? req.body.userMemory.trim().slice(0, 12000) : '';
    const extraAnswers =
      typeof req.body?.extraAnswers === 'string' ? req.body.extraAnswers.trim().slice(0, 4000) : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';
    const behavioralContext =
      req.body?.context && typeof req.body.context === 'object' ? req.body.context : {};

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: MIRROR_SCHEMA,
        systemPrompt: MIRROR_ANALYSIS_SYSTEM_PROMPT,
        userPrompt: `Language: ${lang === 'ar' ? 'Arabic' : 'English'}
User Memory Vault:
${userMemory || 'None uploaded yet'}

Real Behavioral Context from Grip:
${JSON.stringify(behavioralContext).slice(0, 4000)}

${
  extraAnswers
    ? `User Follow-Up Answers to Previous Deep Questions (IMPORTANT — sharpen your analysis directly using these):\n${extraAnswers}`
    : ''
}`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'AI service unavailable.' });
    }
  });

  // 4. Smart Task / Lecture Micro-Steps Chunker
  app.post('/api/ai/chunk-task', async (req: Request, res: Response) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim().slice(0, 300) : '';
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.trim().slice(0, 4000) : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';

    if (!title && !notes) {
      return res.status(400).json({ error: 'Provide a task or lecture title to chunk.' });
    }

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: CHUNK_SCHEMA,
        systemPrompt:
          'You are Grip, an ADHD execution coach. Break the given task or study topic into 4 to 6 concrete, tiny, friction-free physical micro-steps (first step must be 3–5 minutes to break task paralysis; remaining steps 8–18 minutes). Plain text, no markdown.',
        userPrompt: `Language: ${lang === 'ar' ? 'Arabic' : 'English'}\nTask: "${title || 'Study Session'}"\nNotes / Details: """${notes || 'None'}"""`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'AI service unavailable.' });
    }
  });

  // 5. Real Active Recall Mastery Grader (verifies completion vs slide excerpt)
  app.post('/api/ai/verify-recall', async (req: Request, res: Response) => {
    const checkpointTitle =
      typeof req.body?.checkpointTitle === 'string'
        ? req.body.checkpointTitle.trim().slice(0, 200)
        : '';
    const recallQuestions = Array.isArray(req.body?.recallQuestions)
      ? req.body.recallQuestions.slice(0, 5)
      : [];
    const sourceExcerpt =
      typeof req.body?.sourceExcerpt === 'string'
        ? req.body.sourceExcerpt.trim().slice(0, 5000)
        : '';
    const studentAnswer =
      typeof req.body?.studentAnswer === 'string'
        ? req.body.studentAnswer.trim().slice(0, 2500)
        : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';

    if (!studentAnswer) {
      return res.status(400).json({ error: 'Student recall answer is required.' });
    }

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: RECALL_GRADE_SCHEMA,
        systemPrompt: `You are Grip's strict but encouraging Active Recall verifier.
Grade the student's closed-book recall answer honestly against the actual slide content.
- Reject gibberish, random numbers (like "123456"), empty filler, or completely off-topic answers (passed: false, score < 60).
- Pass (passed: true, score >= 60) when the student demonstrates genuine grasp of the core concept/mechanism, even if phrased casually in Egyptian Arabic or brief bullet points.
- Give 1-2 sentences of specific, encouraging feedback and list up to 3 missingPoints if anything important was missed.`,
        userPrompt: `Language: ${lang === 'ar' ? 'Arabic' : 'English'}
Checkpoint: ${checkpointTitle}
Recall Questions Asked: ${recallQuestions.join(' | ')}
Actual Slide Reference:
"""
${sourceExcerpt || checkpointTitle}
"""
Student's Closed-Book Answer:
"""
${studentAnswer}
"""`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'Recall verifier unavailable.' });
    }
  });

  // 6. Ephemeral Chat -> Grip Living Consciousness Distiller (detailed memory synthesis before raw chat auto-deletion)
  app.post('/api/ai/distill-memory', async (req: Request, res: Response) => {
    const transcript = Array.isArray(req.body?.transcript) ? req.body.transcript.slice(-28) : [];
    const existingConsciousness =
      typeof req.body?.existingConsciousness === 'string'
        ? req.body.existingConsciousness.trim().slice(0, 7000)
        : '';
    const importedMemories =
      typeof req.body?.importedMemories === 'string'
        ? req.body.importedMemories.trim().slice(0, 4000)
        : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';

    if (transcript.length === 0) {
      return res.status(400).json({ error: 'Conversation transcript is required to distill.' });
    }

    const formattedTranscript = transcript
      .map((t: { role?: string; text?: string }) => {
        const who = t.role === 'user' ? 'USER' : 'GRIP';
        const body = typeof t.text === 'string' ? t.text.trim().slice(0, 500) : '';
        return body ? `${who}: ${body}` : '';
      })
      .filter(Boolean)
      .join('\n');

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: DISTILL_MEMORY_SCHEMA,
        systemPrompt: `You are Grip's Living Consciousness Memory Architect.
Grip NEVER hoards raw chat transcripts. Before this conversation is permanently deleted, your job is to merge every meaningful detail from the ending chat into Grip's persistent Partner Consciousness so Grip truly knows this person like a long-term accountability partner.

RULES:
- Produce "updatedConsciousness": a rich, detailed, well-structured living profile (plain text with clear section headers, NO markdown bold asterisks) merging the existing consciousness with ALL new signal from the transcript.
- Preserve important long-term facts from existingConsciousness (never erase established identity, goals, triggers, or preferences unless explicitly updated by the user).
- Capture specific, concrete details across these dimensions whenever present:
  1) Identity, field of study/work, personality & preferred communication tone/dialect
  2) Active goals, courses, projects & personal commitments (with deadlines/context)
  3) ADHD/focus triggers, procrastination patterns, energy peaks & what actually helps them start
  4) Financial habits, currency/budget mindset & impulse triggers
  5) Emotional state, recurring frustrations, wins & meaningful personal context
- Omit trivial greetings, boilerplate, or repetitive chatter. Keep updatedConsciousness rich yet dense (target 1,200 to 5,500 characters).
- Also return "sessionHighlights": 2 to 4 short bullet insights extracted specifically from this session.
- Write in ${lang === 'ar' ? 'clear Arabic (preserving the user’s natural terminology)' : 'clear English'}.`,
        userPrompt: `Existing Grip Living Consciousness:
"""
${existingConsciousness || 'None yet — this is the first distilled session.'}
"""

Reference Imported Memories (for context — do not duplicate verbatim unless evolving it):
"""
${importedMemories || 'None'}
"""

Ending Raw Chat Transcript (about to be deleted):
"""
${formattedTranscript}
"""`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'Memory distiller unavailable.' });
    }
  });

  // 7. First-Launch Unified Consciousness Synthesizer (merges Discovery Interview + Multi-AI Memory Vault)
  app.post('/api/ai/synthesize-consciousness', async (req: Request, res: Response) => {
    const answers =
      req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
    const importedMemories =
      typeof req.body?.importedMemories === 'string'
        ? req.body.importedMemories.trim().slice(0, 9000)
        : '';
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    const enginePreference =
      typeof req.body?.enginePreference === 'string' ? req.body.enginePreference : 'gemini';

    try {
      const result = await runModelJson({
        enginePreference,
        responseSchema: SYNTHESIZE_CONSCIOUSNESS_SCHEMA,
        systemPrompt: `You are Grip's Personal Consciousness Architect.
The user just completed a multi-select + custom discovery session AND may have pasted a combined Note exported from their scattered AI accounts (ChatGPT, Gemini, Claude, Grok, Kimi).

Your job:
1. Build "unifiedConsciousness": a rich, deeply personalized, structured partner memory profile (plain text with clean section headers, NO markdown bold asterisks, 1,200 to 5,000 chars) weaving together their discovery answers (daily schedule, prayer/anchor times, ADHD hurdles, anti-vision, vision, habits) AND every valuable pattern/context from their imported multi-AI memories.
2. Extract Dan Koe's Reset Blueprint tailored to them:
   - "antiVision": concise, piercing description of what they refuse to repeat
   - "vision": calm, inspiring description of who they are becoming
   - "oneYearGoal": concrete 1-year Main Quest
   - "oneMonthProject": realistic 1-month Boss Fight
   - "dailyLevers": 2–3 concrete daily actions
3. Create "starterHabits": 2 to 3 REALISTIC habits (never overwhelm an ADHD user with >3 starter habits!) with explicit habit stacking ("attachedTo" from their daily anchors like prayers/morning coffee/commute) and displacement ("replaces" from what they want to drop like Reels/Shorts).
4. Write "partnerGreeting": 2 warm, grounded, zero-fluff sentences welcoming them by showing Grip truly understands them.
Write in ${lang === 'ar' ? 'natural Egyptian/clear Arabic matching their tone' : 'clear, warm English'}.`,
        userPrompt: `Discovery Interview Answers:
${JSON.stringify(answers).slice(0, 4500)}

Combined Imported AI Memories (from their scattered AI accounts):
"""
${importedMemories || 'None pasted yet — rely deeply on their Discovery Interview answers.'}
"""`,
      });
      return res.json(result);
    } catch (error: unknown) {
      const errObj = error as { status?: number; message?: string };
      const status =
        typeof errObj?.status === 'number' && errObj.status >= 400 ? errObj.status : 503;
      return res.status(status).json({ error: errObj?.message || 'Consciousness synthesizer unavailable.' });
    }
  });

  const httpServer = createServer(app);

  if (IS_PROD) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[Grip] Server listening on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`
    );
  });
}

startServer().catch((err) => {
  console.error('[Grip] Fatal startup error:', err);
  process.exit(1);
});
