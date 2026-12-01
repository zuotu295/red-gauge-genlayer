import assert from "node:assert/strict";
import { test } from "node:test";
import { inspectReceipt } from "../src/receipt.js";

test("accepts only FINALIZED + MAJORITY_AGREE + leader SUCCESS", () => {
  const result = inspectReceipt({
    statusName: "FINALIZED",
    result_name: "MAJORITY_AGREE",
    consensus_data: { leader_receipt: [
      { mode: "validator", execution_result: "ERROR" },
      { mode: "leader", execution_result: "SUCCESS" },
    ] },
  });
  assert.equal(result.finalized, true);
  assert.equal(result.consensus, "MAJORITY_AGREE");
  assert.equal(result.execution, "SUCCESS");
});

test("rejects a receipt that is not finalized", () => {
  const result = inspectReceipt({
    statusName: "PENDING",
    result_name: "MAJORITY_AGREE",
    consensus_data: { leader_receipt: { mode: "leader", execution_result: "SUCCESS" } },
  });
  assert.equal(result.finalized, false);
});

test("rejects finalized receipts without majority agreement", () => {
  const result = inspectReceipt({
    statusName: "FINALIZED",
    result_name: "MAJORITY_DISAGREE",
    consensus_data: { leader_receipt: { mode: "leader", execution_result: "SUCCESS" } },
  });
  assert.equal(result.consensus, "MAJORITY_DISAGREE");
  assert.equal(result.execution, "SUCCESS");
});

test("rejects a majority-agreed receipt whose leader execution failed", () => {
  const result = inspectReceipt({
    statusName: "FINALIZED",
    result_name: "MAJORITY_AGREE",
    consensus_data: { leader_receipt: { mode: "leader", execution_result: "ERROR" } },
  });
  assert.equal(result.execution, "ERROR");
});

test("fails closed when the leader receipt is missing", () => {
  const result = inspectReceipt({ status: 7, result_name: "MAJORITY_AGREE", consensus_data: {} });
  assert.equal(result.finalized, true);
  assert.equal(result.execution, "UNKNOWN");
});

test("supports the status_name compatibility field", () => {
  const result = inspectReceipt({
    status_name: "FINALIZED",
    result_name: "MAJORITY_AGREE",
    consensus_data: { leader_receipt: { mode: "leader", execution_result: "SUCCESS" } },
  });
  assert.equal(result.finalized, true);
});
