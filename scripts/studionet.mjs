import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { createAccount, createClient, generatePrivateKey } from "genlayer-js";
import { endpoint, leaderReceipt, reader, sleep, studionet, verifyNetwork } from "./network.mjs";

export function lab(sourceFile) {
  const source = readFileSync(sourceFile, "utf8");
  const sourceSha256 = createHash("sha256").update(source).digest("hex");
  const ephemeral = process.env.STUDIO_SIGNERS === "ephemeral";
  function signer(variable) {
    const key = ephemeral ? generatePrivateKey() : process.env[variable];
    assert.match(key ?? "", /^0x[0-9a-f]{64}$/i, "A test signer is required");
    const account = createAccount(key);
    return { address: account.address.toLowerCase(), checksum: account.address,
      client: createClient({ chain: studionet, account }) };
  }
  const owner = signer("STUDIO_OWNER_KEY");
  const delegate = signer("STUDIO_DELEGATE_KEY");
  assert.notEqual(owner.address, delegate.address, "Signers must be distinct");
  const path = process.env.STUDIO_EVIDENCE_PATH ?? ".private/studionet.json";
  const evidence = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {
    chainId: 61999, rpc: endpoint, sourceFile, sourceSha256,
    owner: owner.address, delegate: delegate.address, steps: {},
  };
  assert.equal(evidence.sourceSha256, sourceSha256);
  assert.equal(evidence.owner, owner.address);
  assert.equal(evidence.delegate, delegate.address);
  mkdirSync(dirname(path), { recursive: true });
  const save = () => writeFileSync(path, JSON.stringify(evidence, null, 2) + "\n");
  const funded = new Set();
  const ledger = (functionName, ...args) => reader.readContract({
    address: evidence.address, functionName, args, transactionHashVariant: "latest-final",
  });
  async function read(method, ...args) {
    const result = await ledger(method, ...args);
    return result ? JSON.parse(result) : null;
  }
  async function tx(label, method, args, check, { actor = owner, expectedError } = {}) {
    let entry = evidence.steps[label];
    if (entry?.verified) return entry.readback;
    if (!entry) {
      await verifyNetwork();
      assert.equal(await reader.request({ method: "eth_gasPrice", params: [] }).then(BigInt), 0n);
      const fees = await actor.client.estimateTransactionFees();
      assert(fees.feeValue <= 200000000000000000n, "Consensus fee deposit exceeds cap");
      if (ephemeral && !funded.has(actor.address)) {
        const hash = await reader.request({ method: "sim_fundAccount", params: [actor.checksum, "2000000000000000000"] });
        evidence.faucet ??= {};
        evidence.faucet[actor.address] = hash;
        funded.add(actor.address);
      }
      assert(await reader.getBalance({ address: actor.checksum }).then(BigInt) >= fees.feeValue);
      entry = { method, args, sender: actor.address, feeDeposit: fees.feeValue.toString(), expectedError, hash: null };
      evidence.steps[label] = entry;
      save();
      const consensus = { leaderOnly: false, fees };
      entry.hash = method === "deploy"
        ? await actor.client.deployContract({ code: source, args, ...consensus })
        : await actor.client.writeContract({ address: evidence.address, functionName: method, args, value: 0n, ...consensus });
      save();
    }
    assert(entry.hash, "An ambiguous submission requires RPC investigation before any retry");
    console.log(label, entry.hash);
    let receipt;
    for (let checks = 0; checks < 120; checks += 1) {
      receipt = await reader.getTransaction({ hash: entry.hash }).catch(() => null);
      if (receipt?.statusName === "FINALIZED") break;
      if (["UNDETERMINED", "CANCELED", "LEADER_TIMEOUT", "VALIDATORS_TIMEOUT"].includes(receipt?.statusName)) {
        throw Error("Terminal status " + receipt.statusName);
      }
      await sleep(4000);
    }
    assert.equal(receipt?.statusName, "FINALIZED");
    assert.equal(receipt.from_address.toLowerCase(), actor.address);
    assert.equal(receipt.result_name, "MAJORITY_AGREE");
    const leader = leaderReceipt(receipt);
    entry.status = receipt.statusName;
    entry.consensus = receipt.result_name;
    entry.execution = leader.execution_result;
    if (entry.execution !== "SUCCESS") entry.error = JSON.stringify(leader.result);
    save();
    assert.equal(entry.execution, expectedError ? "ERROR" : "SUCCESS", entry.error);
    if (expectedError) assert(entry.error.includes(expectedError), entry.error);
    entry.readback = await check(receipt);
    entry.verified = true;
    save();
    return entry.readback;
  }
  async function deploy(args = []) {
    return tx("deployment", "deploy", args, async (receipt) => {
      evidence.address = receipt.data.contract_address;
      assert.deepEqual(Buffer.from(await reader.getContractCode(evidence.address)), Buffer.from(source));
      return { address: evidence.address, sourceVerified: true };
    });
  }
  return { deploy, read, tx, owner, delegate, evidence, save };
}
