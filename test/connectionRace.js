/**
 * Regression test: concurrent ensureConnection() for the SAME token must not
 * create duplicate WebSocket connections.
 *
 * Reproduces the race where multiple batch tasks call ensureConnection() for
 * one token at the same time. Because the status check happens before the
 * `await waitForConnectionSlot()` yield, two callers can both observe
 * "disconnected" and each call createWebSocketConnection(), leaking the first
 * connection and duplicating message handling.
 *
 * Run: node ./test/connectionRace.js
 */

import assert from "node:assert";
import {
  createConnectionManager,
  connectionQueue,
} from "../src/utils/batch/connectionManager.js";

// Mock tokenStore modelling the real timing: a connection only reports
// "connected" AFTER createWebSocketConnection has been invoked. That is the
// exact condition that lets two concurrent callers both see "disconnected"
// before either one creates a connection.
function makeMockStore() {
  let createCount = 0;
  const status = new Map(); // tokenId -> status

  return {
    getCreateCount: () => createCount,
    getWebSocketStatus: (tokenId) => status.get(tokenId) || "disconnected",
    createWebSocketConnection: (tokenId) => {
      createCount++;
      // Simulate the socket reaching "connected".
      status.set(tokenId, "connected");
    },
    closeWebSocketConnection: (tokenId) => {
      status.set(tokenId, "disconnected");
    },
    sendMessageWithPromise: async () => ({}),
    setBattleVersion: () => {},
  };
}

async function run() {
  const store = makeMockStore();
  const batchSettings = {
    maxActive: 10,
    connectionTimeout: 2000,
    reconnectDelay: 10,
  };
  const tokens = [{ id: "t1", token: "tok-t1", wsUrl: null }];

  // Reset the module-level slot counter (shared singleton across the module).
  connectionQueue.active = 0;

  const mgr = createConnectionManager({
    tokenStore: store,
    batchSettings,
    addLog: () => {},
  });

  // Two tasks concurrently ensure a connection for the SAME token.
  await Promise.all([
    mgr.ensureConnection("t1", tokens),
    mgr.ensureConnection("t1", tokens),
  ]);

  const count = store.getCreateCount();
  assert.strictEqual(
    count,
    1,
    `Expected exactly 1 WebSocket connection for concurrent ensureConnection on the ` +
      `same token, but createWebSocketConnection was called ${count} times ` +
      `(race condition: duplicate connection).`,
  );

  console.log(
    "PASS: concurrent ensureConnection for the same token created exactly 1 connection",
  );
}

run().catch((err) => {
  console.error("FAIL:", err.message);
  process.exit(1);
});
