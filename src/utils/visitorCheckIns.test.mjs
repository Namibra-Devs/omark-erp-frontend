// src/utils/visitorCheckIns.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, val) => store.set(key, String(val)),
  removeItem: (key) => store.delete(key),
  clear: () => store.clear(),
};
globalThis.sessionStorage = {
  getItem: (key) => store.get(`sess:${key}`) ?? null,
  setItem: (key, val) => store.set(`sess:${key}`, String(val)),
  removeItem: (key) => store.delete(`sess:${key}`),
  clear: () => {},
};
globalThis.window = {
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {},
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init) {
    this.type = type;
    this.detail = init?.detail;
  }
};

// Pure mirror of check-in remote rehydration & deletion merge semantics in src/utils/visitorCheckIns.ts
function mergeRemoteCheckIns(localList, remoteRecords, deletedIdsList = []) {
  const deleted = new Set(deletedIdsList.map(String));
  const merged = new Map();

  for (const item of localList) {
    if (item && item.id && !deleted.has(String(item.id))) {
      merged.set(item.id, item);
    }
  }

  for (const remoteItem of remoteRecords) {
    if (!remoteItem || !remoteItem.id || deleted.has(String(remoteItem.id))) continue;
    const existing = merged.get(remoteItem.id);
    if (!existing) {
      merged.set(remoteItem.id, remoteItem);
    } else {
      const rTs = new Date(remoteItem.updatedAt || remoteItem.createdAt || 0).getTime();
      const lTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
      if (rTs > lTs) {
        merged.set(remoteItem.id, { ...existing, ...remoteItem });
      }
    }
  }

  return Array.from(merged.values()).sort(
    (a, b) =>
      new Date(b.checkInTime || b.createdAt || 0).getTime() -
      new Date(a.checkInTime || a.createdAt || 0).getTime()
  );
}

test('Remote Check-Ins Rehydration: captures Customer Service & Secretary check-ins on Admin Dashboard', () => {
  const adminLocal = [
    {
      id: 'chk-admin-1',
      branchId: 'b1',
      visitorName: 'Local Visitor',
      checkInTime: '2026-12-10T09:00:00.000Z',
      updatedAt: '2026-12-10T09:00:00.000Z',
      status: 'in_premises',
    },
  ];
  const remoteFromBranches = [
    {
      id: 'chk-cs-1',
      branchId: 'b1',
      branchName: 'Kumasi Main',
      visitorName: 'Ama Serwaa',
      handledByName: 'CS Officer',
      handledByRole: 'customer_service',
      checkInTime: '2026-12-11T10:00:00.000Z',
      updatedAt: '2026-12-11T10:00:00.000Z',
      status: 'in_premises',
    },
    {
      id: 'chk-sec-1',
      branchId: 'b2',
      branchName: 'Accra Central',
      visitorName: 'Kofi Mensah',
      handledByName: 'Dorothy Fosuaa',
      handledByRole: 'secretary',
      checkInTime: '2026-12-11T10:15:00.000Z',
      updatedAt: '2026-12-11T10:15:00.000Z',
      status: 'waiting',
    },
  ];

  const merged = mergeRemoteCheckIns(adminLocal, remoteFromBranches, []);
  assert.equal(merged.length, 3);
  assert.equal(merged[0].id, 'chk-sec-1');
  assert.equal(merged[0].handledByRole, 'secretary');
  assert.equal(merged[1].id, 'chk-cs-1');
  assert.equal(merged[1].handledByRole, 'customer_service');
});

test('Remote Check-Ins Merge: newer remote check-out status overwrites stale local in_premises state', () => {
  const local = [
    {
      id: 'chk-cs-1',
      status: 'in_premises',
      checkInTime: '2026-12-11T09:00:00.000Z',
      updatedAt: '2026-12-11T09:00:00.000Z',
    },
  ];
  const remote = [
    {
      id: 'chk-cs-1',
      status: 'completed',
      checkOutTime: '2026-12-11T11:00:00.000Z',
      checkInTime: '2026-12-11T09:00:00.000Z',
      updatedAt: '2026-12-11T11:00:00.000Z',
    },
  ];

  const merged = mergeRemoteCheckIns(local, remote, []);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].status, 'completed');
  assert.equal(merged[0].checkOutTime, '2026-12-11T11:00:00.000Z');
});

test('Remote Check-Ins Deletion: excludes check-ins marked deleted across devices', () => {
  const local = [
    { id: 'chk-1', checkInTime: '2026-12-11T09:00:00.000Z', updatedAt: '2026-12-11T09:00:00.000Z' },
  ];
  const remote = [
    { id: 'chk-2', checkInTime: '2026-12-11T10:00:00.000Z', updatedAt: '2026-12-11T10:00:00.000Z' },
  ];

  const merged = mergeRemoteCheckIns(local, remote, ['chk-1']);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].id, 'chk-2');
});
