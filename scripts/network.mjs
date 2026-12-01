import assert from "node:assert/strict";
import { createClient } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { getAddress } from "viem";

const endpoint = "https://studio.genlayer.com/api";
const nativeFetch = globalThis.fetch.bind(globalThis);
let lastRequest = 0;
let queue = Promise.resolve();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input?.url;
  if (url !== endpoint) return nativeFetch(input, init);
  const packet = JSON.parse(init?.body ?? "{}");
  if (packet.method === "gen_getContractCode" && typeof packet.params[0] === "string") {
    packet.params[0] = getAddress(packet.params[0].toLowerCase());
  }
  if (packet.method === "gen_call" && packet.params?.[0]?.to) {
    packet.params[0].to = getAddress(packet.params[0].to.toLowerCase());
  }
  const once = ["eth_sendRawTransaction", "eth_sendTransaction", "sim_fundAccount"].includes(packet.method);
  for (let attempt = 0; ; attempt += 1) {
    async function request() {
      await sleep(Math.max(0, 2100 + lastRequest - Date.now()));
      lastRequest = Date.now();
      const response = await nativeFetch(input, { ...init, body: JSON.stringify(packet) });
      if (!response.ok) throw Error("Studionet HTTP " + response.status);
      const json = await response.clone().json();
      if (json.error?.code === 429 || /rate limit|too many/i.test(json.error?.message ?? "")) {
        throw Error("Studionet RPC rate limit");
      }
      return response;
    }
    const next = queue.then(request);
    queue = next.catch(() => {});
    try {
      return await next;
    } catch (error) {
      if (once || attempt === 3) throw error;
      await sleep(2100 * (attempt + 1));
    }
  }
};

export { endpoint, sleep, studionet };
export const reader = createClient({ chain: studionet });
export async function verifyNetwork() {
  assert.equal(Number(await reader.getChainId()), 61999);
}
export function leaderReceipt(receipt) {
  const leaders = [receipt.consensus_data?.leader_receipt].flat();
  return leaders.find((row) => row?.mode === "leader") ?? leaders[0];
}
