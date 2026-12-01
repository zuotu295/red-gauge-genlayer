import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getAddress } from "viem";
import { reader, verifyNetwork } from "./network.mjs";

const [packer, reference] = process.argv.slice(2);
assert(packer && /^[a-z0-9-]{1,48}$/.test(reference ?? ""),
  "Usage: npm run --silent export:dispatch -- <packer> <reference>");
const { address } = JSON.parse(readFileSync("src/deployment.json", "utf8"));
await verifyNetwork();
const raw = await reader.readContract({
  address, functionName: "get_consignment", args: [getAddress(packer.toLowerCase()), reference],
  transactionHashVariant: "latest-final",
});
assert(raw, "No finalized record");
const record = JSON.parse(raw);
assert.equal(record.state, "DISPATCHED", "Dispatch handoff is not released");
console.log(JSON.stringify({ chainId: 61999, contract: address, record }, null, 2));
