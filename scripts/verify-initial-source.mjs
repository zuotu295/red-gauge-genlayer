import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAddress } from "viem";
import { reader, leaderReceipt, verifyNetwork } from "./network.mjs";

const archive = JSON.parse(readFileSync("evidence/initial-source-attempt.json", "utf8"));
await verifyNetwork();
for (const hash of [
  archive.steps["counter-ready-gauge"].hash,
  "0xa2d230ffd2fbf8a6871cb603b01311a678564e30345c5022a9f964f6b53d0a59",
]) {
  const receipt = await reader.getTransaction({ hash });
  const leader = leaderReceipt(receipt);
  assert.equal(receipt.statusName, "FINALIZED");
  assert.equal(receipt.result_name, "MAJORITY_DISAGREE");
  assert.equal(leader.execution_result, "ERROR");
  assert.match(leader.genvm_result.stderr, /WEBPAGE_LOAD_FAILED/);
  assert.match(leader.genvm_result.stderr, /403/);
  console.log(hash, receipt.statusName, receipt.result_name, leader.execution_result, "upstream HTTP 403");
}
const original = JSON.parse(await reader.readContract({
  address: archive.address, functionName: "get_consignment",
  args: [getAddress(archive.owner), "counter-ready"], transactionHashVariant: "latest-final",
}));
assert.equal(original.state, "LODGED");
assert.equal(original.limits, undefined);
console.log("Original acceptance record remains LODGED with no agreed limits");
