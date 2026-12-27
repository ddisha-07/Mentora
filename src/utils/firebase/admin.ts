import type { App, ServiceAccount } from 'firebase-admin/app';
import type { Auth } from 'firebase-admin/auth';
import type { Firestore } from 'firebase-admin/firestore';
import type { Storage } from 'firebase-admin/storage';

function cleanPrivateKey(key: string | undefined): string | undefined {
  if (!key) return undefined;
  let cleaned = key.trim();
  // Strip surrounding quotes if present (e.g. from copy-pasting from .env file into Vercel)
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n');
}

function cleanEnvString(val: string | undefined): string | undefined {
  if (!val) return undefined;
  let cleaned = val.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  return cleaned;
}

function parseServiceAccountJson(raw: string): Record<string, any> {
  try {
    return JSON.parse(raw);
  } catch {
    // Repair literal newlines inside the "private_key" field if pasted into a multiline field
    const repaired = raw.replace(
      /("private_key"\s*:\s*")([\s\S]*?)(")/,
      (_match, prefix, body, suffix) =>
        `${prefix}${String(body).replace(/\r?\n/g, '\\n')}${suffix}`
    );
    return JSON.parse(repaired);
  }
}

let lastAdminInitReason: string | null = null;

function getServiceAccount(): ServiceAccount | null {
  try {
    // 1. Check if FIREBASE_SERVICE_ACCOUNT_KEY environment variable exists
    const serviceAccountKey = cleanEnvString(process.env.FIREBASE_SERVICE_ACCOUNT_KEY);
    if (serviceAccountKey) {
      try {
        const trimmed = serviceAccountKey.trim();
        let parsed: any;
        if (trimmed.startsWith('{')) {
          parsed = parseServiceAccountJson(trimmed);
        } else {
          // Handle base64 encoded service account key if supplied
          const decoded = Buffer.from(trimmed, 'base64').toString('utf-8');
          parsed = parseServiceAccountJson(decoded);
        }

        if (parsed && typeof parsed === 'object') {
          if (typeof parsed.private_key === 'string') {
            parsed.private_key = cleanPrivateKey(parsed.private_key);
          }
          if (!parsed.private_key || !parsed.client_email) {
            lastAdminInitReason =
              'FIREBASE_SERVICE_ACCOUNT_KEY JSON is missing client_email or private_key.';
          } else {
            return parsed as ServiceAccount;
          }
        }
      } catch (error: any) {
        lastAdminInitReason = `Failed to parse FIREBASE_SERVICE_ACCOUNT_KEY (${error?.message || 'invalid JSON'}).`;
        console.error('Firebase Admin:', lastAdminInitReason);
      }
    }

    // 2. Fallback to individual environment variables
    const clientEmail = cleanEnvString(process.env.FIREBASE_CLIENT_EMAIL);
    const privateKey = cleanPrivateKey(process.env.FIREBASE_PRIVATE_KEY);

    // Auto-extract projectId from clientEmail if not explicitly provided
    let projectId =
      cleanEnvString(process.env.FIREBASE_PROJECT_ID) ||
      cleanEnvString(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID);

    if (!projectId && clientEmail && clientEmail.includes('@')) {
      const domainPart = clientEmail.split('@')[1];
      if (domainPart && domainPart.includes('.')) {
        projectId = domainPart.split('.')[0];
      }
    }

    if (projectId && clientEmail && privateKey) {
      return {
        projectId,
        clientEmail,
        privateKey,
      } as ServiceAccount;
    }

    if (!lastAdminInitReason) {
      lastAdminInitReason = `Missing credentials (projectId=${Boolean(projectId)}, clientEmail=${Boolean(clientEmail)}, privateKey=${Boolean(privateKey)}, serviceAccountKey=${Boolean(serviceAccountKey)}).`;
    }
    return null;
  } catch (error: any) {
    lastAdminInitReason = `Service account error: ${error?.message || 'unknown'}`;
    console.error('Firebase Admin: Error determining service account credentials:', error);
    return null;
  }
}

/**
 * Safely require firebase-admin modules without crashing the Node.js serverless process
 * if the package or any transitive dependency is missing or incompatible in the deployment environment.
 */
function getAppModule(): {
  getApps: () => App[];
  initializeApp: (options: any) => App;
  cert: (sa: any) => any;
} | null {
  try {
    const appModule = require('firebase-admin/app');
    return {
      getApps: appModule.getApps,
      initializeApp: appModule.initializeApp,
      cert: appModule.cert,
    };
  } catch (error: any) {
    lastAdminInitReason = `firebase-admin/app load failed (${error?.message || 'not found'})`;
    console.warn('Firebase Admin app module not available in current runtime:', error);
    return null;
  }
}

function getFirebaseAdminApp(): App | null {
  try {
    const mods = getAppModule();
    if (!mods) return null;

    if (mods.getApps().length > 0) {
      lastAdminInitReason = null;
      return mods.getApps()[0];
    }

    const credentials = getServiceAccount();
    if (!credentials) {
      return null;
    }

    const projectId =
      (credentials as any).projectId ||
      (credentials as any).project_id ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    const app = mods.initializeApp({
      credential: mods.cert(credentials),
      databaseURL: projectId ? `https://${projectId}.firebaseio.com` : undefined,
    });
    lastAdminInitReason = null;
    return app;
  } catch (error: any) {
    lastAdminInitReason = `cert/initializeApp failed (${error?.message || 'invalid key'})`;
    console.error('Firebase Admin: Initialization failed:', error);
    return null;
  }
}

/**
 * Proxy helper that avoids throwing on property inspection by frameworks (Next.js/React/Node),
 * and defers error throwing to method invocation inside route handlers.
 */
function createFirebaseProxy<T extends object>(
  getter: (app: App) => T | null,
  serviceName: string
): T {
  return new Proxy({} as T, {
    get(_target, prop, receiver) {
      if (prop === 'then') return undefined;
      if (prop === Symbol.toStringTag) return serviceName;
      if (typeof prop === 'symbol') return undefined;

      // Handle common framework/React/Node inspection properties safely without throwing
      if (
        prop === '$$typeof' ||
        prop === '__esModule' ||
        prop === 'default' ||
        prop === 'toJSON' ||
        prop === 'constructor' ||
        prop === 'valueOf' ||
        prop === 'toString' ||
        prop === 'inspect'
      ) {
        return undefined;
      }

      const app = getFirebaseAdminApp();
      const instance = app ? getter(app) : null;
      if (!app || !instance) {
        // Return a callable function that throws at invocation time inside the route handler
        return (..._args: any[]) => {
          const detail = lastAdminInitReason ? ` (${lastAdminInitReason})` : '';
          throw new Error(
            `Firebase Admin ${serviceName} is not initialized${detail}. Please ensure FIREBASE_SERVICE_ACCOUNT_KEY or FIREBASE_CLIENT_EMAIL + FIREBASE_PRIVATE_KEY are configured in your environment.`
          );
        };
      }

      const value = Reflect.get(instance as object, prop, receiver);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
  });
}

const adminAuth: Auth = createFirebaseProxy(
  (app) => {
    try {
      const authModule = require('firebase-admin/auth');
      return authModule.getAuth(app);
    } catch (error: any) {
      lastAdminInitReason = `firebase-admin/auth load failed (${error?.message || 'error'})`;
      console.warn('Firebase Admin Auth load failed:', error);
      return null;
    }
  },
  'Auth'
);

const adminDb: Firestore = createFirebaseProxy(
  (app) => {
    try {
      const firestoreModule = require('firebase-admin/firestore');
      return firestoreModule.getFirestore(app);
    } catch (error: any) {
      lastAdminInitReason = `firebase-admin/firestore load failed (${error?.message || 'error'})`;
      console.warn('Firebase Admin Firestore load failed:', error);
      return null;
    }
  },
  'Firestore'
);

const adminStorage: Storage = createFirebaseProxy(
  (app) => {
    try {
      const storageModule = require('firebase-admin/storage');
      return storageModule.getStorage(app);
    } catch (error: any) {
      lastAdminInitReason = `firebase-admin/storage load failed (${error?.message || 'error'})`;
      console.warn('Firebase Admin Storage load failed:', error);
      return null;
    }
  },
  'Storage'
);

const FieldValue = new Proxy({} as any, {
  get(_target, prop) {
    try {
      const firestoreModule = require('firebase-admin/firestore');
      if (firestoreModule && firestoreModule.FieldValue) {
        return Reflect.get(firestoreModule.FieldValue, prop);
      }
    } catch {}
    // Fallback implementations
    if (prop === 'serverTimestamp') return () => new Date();
    if (prop === 'increment') return (n: number) => n;
    if (prop === 'arrayUnion') return (...elements: any[]) => elements;
    if (prop === 'arrayRemove') return (...elements: any[]) => elements;
    if (prop === 'delete') return () => null;
    return () => undefined;
  },
});

export { adminAuth, adminDb, adminStorage, FieldValue };
