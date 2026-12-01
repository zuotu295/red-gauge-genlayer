import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reader, leaderReceipt, verifyNetwork } from "./network.mjs";
import { getAddress } from "viem";

const { address } = JSON.parse(readFileSync("src/deployment.json", "utf8"));
const records = JSON.parse(readFileSync("evidence/browser-transactions.json", "utf8"));
await verifyNetwork();
for (const record of records) {
  for (const [key, actor] of [["lodge", record.packer], ["gauge", record.dispatcher], ["dispatch", record.dispatcher]]) {
    if (key === "dispatch" && record.kind === "fail") continue;
    const hash = record[key].split("/").at(-1);
    assert.match(hash, /^0x[0-9a-f]{64}$/i);
    const receipt = await reader.getTransaction({ hash });
    assert.equal(receipt.statusName, "FINALIZED");
    assert.equal(receipt.result_name, "MAJORITY_AGREE");
    assert.equal(leaderReceipt(receipt)?.execution_result, "SUCCESS");
    assert.equal(receipt.from_address.toLowerCase(), actor.toLowerCase());
    assert.equal(receipt.to_address.toLowerCase(), address.toLowerCase());
    console.log(record.reference, key, receipt.statusName, "SUCCESS", hash);
  }
  const job = JSON.parse(await reader.readContract({
    address, functionName: "get_consignment", args: [getAddress(record.packer), record.reference],
    transactionHashVariant: "latest-final",
  }));
  assert.equal(job.state, record.kind === "pass" ? "DISPATCHED" : "HELD");
  assert.equal(job.dispatcher.toLowerCase(), record.dispatcher.toLowerCase());
  assert.deepEqual(job.exceeded, record.kind === "pass" ? [] : ["depth"]);
  console.log(record.reference, "latest-final", job.state, job.exceeded);
}
