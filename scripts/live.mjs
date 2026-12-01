import assert from "node:assert/strict";
import { lab } from "./studionet.mjs";

const { deploy, read, tx, owner, delegate, evidence, save } = lab("contracts/red_gauge.py");
await deploy();
evidence.finalReadbacks = [];
for (const [ref, actual, state] of [
  ["counter-ready", [240, 165, 5, 100], "CLEARED"],
  ["thick-envelope", [240, 165, 6, 100], "HELD"],
]) {
  const args = [owner.checksum, ref];
  const get = () => read("get_consignment", ...args);
  const opened = await tx(ref + "-lodge", "lodge", [ref, delegate.checksum, "LETTER", ...actual], async () => {
    const record = await get();
    assert.equal(record.state, "LODGED");
    assert.deepEqual(record.actual, actual);
    return record;
  });
  if (state === "CLEARED") {
    await tx("wrong-dispatcher", "gauge", args, async () => {
      const row = await get();
      assert.deepEqual(row, opened);
      return row;
    }, { expectedError: "DISPATCHER_REQUIRED" });
  }
  const measured = await tx(ref + "-gauge", "gauge", args, async () => {
    const row = await get();
    assert.equal(row.state, state);
    assert.deepEqual(row.limits.LETTER, [240, 165, 5, 100]);
    assert.deepEqual(row.exceeded, state === "HELD" ? ["depth"] : []);
    return row;
  }, { actor: delegate });
  const final = state === "HELD" ? measured : await tx("dispatch", "dispatch", args, async () => {
    const row = await get();
    assert.equal(row.state, "DISPATCHED");
    assert.deepEqual(row.limits, measured.limits);
    return row;
  }, { actor: delegate });
  await tx(ref + "-rejected-dispatch", "dispatch", args, async () => {
    const row = await get();
    assert.deepEqual(row, final);
    return row;
  }, { actor: delegate, expectedError: "NOT_CLEARED" });
  evidence.finalReadbacks.push({ method: "get_consignment", args, snapshot: final });
  save();
}
