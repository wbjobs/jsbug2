/**
 * Regression test: DataWriter must NOT share a write buffer across instances.
 *
 * Bug: bonProtocol.js used a module-level `_shared` Uint8Array as the write
 * buffer for every DataWriter instance. When two encodes were interleaved
 * (e.g. multiple WebSocket connections encoding messages), their writes landed
 * in the SAME physical array and clobbered each other. getBytes() also handed
 * out views into that shared buffer, so already-produced bytes could be
 * overwritten by a later encode -> garbage on the wire -> server disconnect.
 *
 * Run: node ./test/bonBufferIsolation.test.js
 */
import { DataWriter } from "../src/utils/bonProtocol.js";

let failures = 0;
function check(name, cond) {
  if (cond) {
    console.log(`  ok   - ${name}`);
  } else {
    failures++;
    console.error(`  FAIL - ${name}`);
  }
}
function eqBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

console.log("DataWriter buffer isolation");

// 1) Interleaved writes to two instances must not corrupt each other.
//    Models two connections encoding at the same time.
{
  const w1 = new DataWriter();
  const w2 = new DataWriter();
  w1.writeInt8(0x11);
  w2.writeInt8(0x22);
  w1.writeInt8(0x33);
  w2.writeInt8(0x44);
  const b1 = w1.getBytes(true);
  const b2 = w2.getBytes(true);
  check("instance 1 keeps its own bytes [0x11,0x33]", eqBytes(b1, [0x11, 0x33]));
  check("instance 2 keeps its own bytes [0x22,0x44]", eqBytes(b2, [0x22, 0x44]));
}

// 2) Bytes already produced by one instance must survive a later encode on
//    another instance (the "queued message gets overwritten" symptom).
{
  const a = new DataWriter();
  a.writeInt8(0xaa);
  a.writeInt8(0xbb);
  const aBytes = a.getBytes(false); // view into a's buffer

  const b = new DataWriter();
  b.writeInt8(0xcc);
  b.writeInt8(0xdd);

  check(
    "earlier instance's bytes are not overwritten by a later encode",
    eqBytes(aBytes, [0xaa, 0xbb]),
  );
}

// 3) Growing one instance's buffer (ensureBuffer) must not affect another.
{
  const small = new DataWriter();
  small.writeInt8(0x01);
  small.writeInt8(0x02);

  const big = new DataWriter();
  for (let i = 0; i < 600000; i++) big.writeInt8(0x09); // forces buffer growth

  const smallBytes = small.getBytes(true);
  check(
    "small instance survives another instance's buffer growth",
    eqBytes(smallBytes, [0x01, 0x02]),
  );
}

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
} else {
  console.log("\nAll checks passed");
}
