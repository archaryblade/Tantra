import assert from 'node:assert/strict';

interface SimAuth {
  uid: string;
  emailVerified: boolean;
}

const VALID_ID = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

function validateUserWrite(
  auth: SimAuth | null,
  userId: string,
  payload: Record<string, unknown>,
  serverTimeSentinel: symbol
): boolean {
  if (!auth || !auth.emailVerified || auth.uid !== userId || !VALID_ID.test(userId)) return false;
  const keys = Object.keys(payload);
  const req = ['uid', 'displayName', 'email', 'language', 'createdAt', 'updatedAt'];
  const allowed = new Set([...req, 'photoUrl']);
  if (!req.every((k) => keys.includes(k))) return false;
  if (!keys.every((k) => allowed.has(k))) return false;
  if (payload.uid !== userId || payload.uid !== auth.uid) return false;
  if (typeof payload.displayName !== 'string' || payload.displayName.length < 1 || payload.displayName.length > 80) return false;
  if (typeof payload.email !== 'string' || payload.email.length < 3 || payload.email.length > 160) return false;
  if ('photoUrl' in payload && (typeof payload.photoUrl !== 'string' || payload.photoUrl.length > 500)) return false;
  if (payload.language !== 'en' && payload.language !== 'si') return false;
  if (payload.createdAt !== serverTimeSentinel || payload.updatedAt !== serverTimeSentinel) return false;
  return true;
}

function validateWorkspaceWrite(
  auth: SimAuth | null,
  userId: string,
  docId: string,
  payload: Record<string, unknown>,
  serverTimeSentinel: symbol
): boolean {
  if (!auth || !auth.emailVerified || auth.uid !== userId || !VALID_ID.test(userId) || !VALID_ID.test(docId)) return false;
  const req = ['ownerId', 'docType', 'rev', 'clientUpdatedMs', 'payload', 'createdAt', 'updatedAt'];
  const keys = Object.keys(payload);
  if (!req.every((k) => keys.includes(k)) || keys.length !== req.length) return false;
  if (payload.ownerId !== userId || payload.ownerId !== auth.uid) return false;
  if (payload.docType !== docId || !['core', 'plan', 'studyBank'].includes(String(payload.docType))) return false;
  if (!Number.isInteger(payload.rev) || (payload.rev as number) < 1 || (payload.rev as number) > 100000000) return false;
  if (!Number.isInteger(payload.clientUpdatedMs) || (payload.clientUpdatedMs as number) < 0) return false;
  if (!payload.payload || typeof payload.payload !== 'object' || Array.isArray(payload.payload)) return false;
  if (Object.keys(payload.payload as Record<string, unknown>).length > 64) return false;
  if (payload.createdAt !== serverTimeSentinel || payload.updatedAt !== serverTimeSentinel) return false;
  return true;
}

function validateDayWrite(
  auth: SimAuth | null,
  userId: string,
  dayKey: string,
  payload: Record<string, unknown>,
  serverTimeSentinel: symbol
): boolean {
  if (!auth || !auth.emailVerified || auth.uid !== userId || !VALID_ID.test(userId) || !VALID_DAY_KEY.test(dayKey)) return false;
  const req = ['ownerId', 'dayKey', 'track', 'blocksClass', 'blocksHome', 'meta', 'createdAt', 'updatedAt'];
  const keys = Object.keys(payload);
  if (!req.every((k) => keys.includes(k)) || keys.length !== req.length) return false;
  if (payload.ownerId !== userId || payload.ownerId !== auth.uid) return false;
  if (payload.dayKey !== dayKey) return false;
  if (payload.track !== 'class' && payload.track !== 'home') return false;
  if (!Array.isArray(payload.blocksClass) || payload.blocksClass.length > 60) return false;
  if (payload.blocksClass.length > 0 && (typeof payload.blocksClass[0] !== 'object' || payload.blocksClass[0] === null)) return false;
  if (!Array.isArray(payload.blocksHome) || payload.blocksHome.length > 60) return false;
  if (payload.blocksHome.length > 0 && (typeof payload.blocksHome[0] !== 'object' || payload.blocksHome[0] === null)) return false;
  if (!payload.meta || typeof payload.meta !== 'object' || Array.isArray(payload.meta)) return false;
  if (Object.keys(payload.meta as Record<string, unknown>).length > 16) return false;
  if (payload.createdAt !== serverTimeSentinel || payload.updatedAt !== serverTimeSentinel) return false;
  return true;
}

const SERVER_TIME = Symbol('request.time');
const u1: SimAuth = { uid: 'u1', emailVerified: true };
const u2: SimAuth = { uid: 'u2', emailVerified: true };
const unverified: SimAuth = { uid: 'u1', emailVerified: false };

// Valid baselines
assert.equal(
  validateUserWrite(u1, 'u1', {
    uid: 'u1',
    displayName: 'Student One',
    email: 's1@example.com',
    language: 'en',
    createdAt: SERVER_TIME,
    updatedAt: SERVER_TIME,
  }, SERVER_TIME),
  true
);

// Dirty Dozen checks (all must be denied)
assert.equal(validateUserWrite(null, 'u1', {}, SERVER_TIME), false); // 1-2 unauthenticated
assert.equal(validateUserWrite(unverified, 'u1', { uid: 'u1', displayName: 'A', email: 'a@b.c', language: 'en', createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 3 unverified
assert.equal(validateWorkspaceWrite(u2, 'u1', 'core', { ownerId: 'u1', docType: 'core', rev: 1, clientUpdatedMs: 1, payload: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 4-5 cross-user
assert.equal(validateWorkspaceWrite(u1, 'u1', 'core', { ownerId: 'u2', docType: 'core', rev: 1, clientUpdatedMs: 1, payload: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 6 spoofed ownerId
assert.equal(validateUserWrite(u1, 'u1', { uid: 'u1', displayName: 'A', email: 'a@b.c', language: 'en', isAdmin: true, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 7 shadow field
assert.equal(validateWorkspaceWrite(u1, 'u1', 'bad/id', { ownerId: 'u1', docType: 'bad/id', rev: 1, clientUpdatedMs: 1, payload: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 8 path poisoning
assert.equal(validateWorkspaceWrite(u1, 'u1', 'core', { ownerId: 'u1', docType: 'plan', rev: 1, clientUpdatedMs: 1, payload: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 9 docType mismatch
assert.equal(validateDayWrite(u1, 'u1', 'not-a-date', { ownerId: 'u1', dayKey: 'not-a-date', track: 'home', blocksClass: [], blocksHome: [], meta: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 10 bad dayKey
assert.equal(validateWorkspaceWrite(u1, 'u1', 'core', { ownerId: 'u1', docType: 'core', rev: 1, clientUpdatedMs: 1, payload: {}, createdAt: '2026-01-01', updatedAt: SERVER_TIME }, SERVER_TIME), false); // 11 forged timestamp
assert.equal(validateDayWrite(u1, 'u1', '2026-11-30', { ownerId: 'u1', dayKey: '2026-11-30', track: 'home', blocksClass: [], blocksHome: ['not-a-map'], meta: {}, createdAt: SERVER_TIME, updatedAt: SERVER_TIME }, SERVER_TIME), false); // 12 array element poison
console.log('PASS: All 12 Dirty Dozen security invariants verified.');
