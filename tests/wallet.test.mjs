import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";

globalThis.window = new EventTarget();
const wallet = await import("../src/wallet.js");

test("wallet selection, network switching and identity changes", async () => {
  const first = "0x0000000000000000000000000000000000000001";
  const second = "0x0000000000000000000000000000000000000002";
  const events = new EventEmitter();
  let accounts = [first];
  let chain = "0x1";
  let added = false;
  const calls = [];
  const provider = {
    on: events.on.bind(events),
    removeListener: events.removeListener.bind(events),
    async request({ method, params }) {
      calls.push(method);
      if (method === "eth_requestAccounts" || method === "eth_accounts") return accounts;
      if (method === "eth_chainId") return chain;
      if (method === "wallet_switchEthereumChain") {
        if (!added) throw Object.assign(Error("Unknown chain"), { code: 4902 });
        chain = params[0].chainId;
        events.emit("chainChanged", chain);
      }
      if (method === "wallet_addEthereumChain") {
        assert.equal(params[0].rpcUrls[0], "https://studio.genlayer.com/api");
        added = true;
      }
    },
  };
  const announcement = new Event("eip6963:announceProvider");
  Object.defineProperty(announcement, "detail", { value: { provider, info: { name: "Controlled wallet", rdns: "test.wallet" } } });
  window.dispatchEvent(announcement);
  let changes = 0;
  await wallet.connectExternal(wallet.wallets()[0], () => changes++);
  assert.equal(wallet.session().address, first);
  await assert.rejects(wallet.signer(first), /Studionet/);
  await wallet.switchNetwork();
  assert.equal(wallet.session().chainId, 61999);
  assert.ok(calls.includes("wallet_addEthereumChain"));
  assert.equal((await wallet.signer(first)).account.address, first);
  accounts = [second];
  events.emit("accountsChanged", accounts);
  assert.equal(wallet.session().address, second);
  await assert.rejects(wallet.signer(first), /changed/);
  assert.equal((await wallet.signer(second)).account.address, second);
  assert.equal(changes, 2);
  wallet.disconnect();
  assert.equal(wallet.session(), undefined);
  assert.equal(events.listenerCount("accountsChanged"), 0);
});

test("demo roles use distinct accounts and reset clears the selected wallet", () => {
  wallet.useDemo("Packer");
  const first = wallet.session().address;
  wallet.useDemo("Dispatcher");
  assert.notEqual(wallet.session().address, first);
  wallet.useDemo("Packer");
  assert.equal(wallet.session().address, first);
  wallet.resetDemos();
  assert.deepEqual(wallet.demoNames(), []);
  assert.equal(wallet.session(), undefined);
});
