import { createAccount, createClient, generatePrivateKey } from "genlayer-js";
import { studionet } from "genlayer-js/chains";
import { formatEther, isAddress } from "viem";

export const reader = createClient({ chain: studionet });
export const explorer = "https://explorer-studio.genlayer.com";
const rpc = "https://studio.genlayer.com/api";
const chain = "0xf22f";
const discovered = new Map();
const demos = new Map();
let current;
let unsubscribe = () => {};

window.addEventListener("eip6963:announceProvider", ({ detail }) => {
  if (detail?.provider?.request && detail.info?.rdns) discovered.set(detail.info.rdns, detail);
});

export function wallets() {
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  const ethereum = window.ethereum;
  const entries = [...discovered].map(([id, item]) => ({ id, name: item.info.name, provider: item.provider }));
  const candidates = [...(ethereum?.providers ?? [ethereum]), window.okxwallet?.ethereum, window.okxwallet];
  for (const provider of candidates) {
    if (!provider?.request || entries.some((row) => row.provider === provider)) continue;
    const name = provider.isOkxWallet || provider.isOKExWallet || provider === window.okxwallet
      ? "OKX Wallet" : provider.isMetaMask ? "MetaMask" : "Browser wallet";
    entries.push({ id: "fallback-" + entries.length, name, provider });
  }
  return entries;
}

export function session() { return current; }
export function demoNames() { return [...demos.keys()]; }

export function disconnect() {
  unsubscribe();
  unsubscribe = () => {};
  current = undefined;
}

export function resetDemos() {
  if (current?.mode === "demo") disconnect();
  demos.clear();
}

export function useDemo(role) {
  disconnect();
  if (!demos.has(role)) demos.set(role, createAccount(generatePrivateKey()));
  const account = demos.get(role);
  current = { mode: "demo", name: "Demo / Test Wallet · " + role, address: account.address,
    chainId: 61999, client: createClient({ chain: studionet, account }) };
}

export async function connectExternal(option, onChange) {
  const { provider, name } = option;
  const addresses = await provider.request({ method: "eth_requestAccounts" });
  const network = await provider.request({ method: "eth_chainId" });
  if (!isAddress(addresses?.[0] ?? "")) throw Error("No valid signing account selected.");
  disconnect();
  const next = { mode: "external", name, provider, address: addresses[0], chainId: Number(network) };
  current = next;
  const onAccounts = (accounts) => {
    if (current !== next) return;
    if (!isAddress(accounts?.[0] ?? "")) disconnect();
    else next.address = accounts[0];
    onChange();
  };
  const onNetwork = (value) => {
    if (current !== next) return;
    next.chainId = Number(value);
    onChange();
  };
  const onDisconnect = () => { if (current === next) { disconnect(); onChange(); } };
  const listeners = [["accountsChanged", onAccounts], ["chainChanged", onNetwork], ["disconnect", onDisconnect]];
  listeners.forEach(([event, fn]) => provider.on?.(event, fn));
  unsubscribe = () => listeners.forEach(([event, fn]) => provider.removeListener?.(event, fn));
}

export async function switchNetwork() {
  const selected = current;
  if (!selected?.provider) throw Error("Connect a browser wallet first.");
  try {
    await selected.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chain }] });
  } catch (error) {
    if (Number(error.code ?? error.data?.originalError?.code) !== 4902) throw error;
    await selected.provider.request({ method: "wallet_addEthereumChain", params: [{
      chainId: chain, chainName: "GenLayer Stable Studionet", rpcUrls: [rpc],
      nativeCurrency: { name: "GEN", symbol: "GEN", decimals: 18 }, blockExplorerUrls: [explorer],
    }] });
    await selected.provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: chain }] });
  }
  selected.chainId = Number(await selected.provider.request({ method: "eth_chainId" }));
}

export async function balance(address) {
  return formatEther(await reader.getBalance({ address }));
}

export async function fundDemo() {
  const selected = current;
  if (selected?.mode !== "demo") throw Error("Choose a Demo / Test Wallet.");
  if (Number(await reader.getChainId()) !== 61999) throw Error("Unexpected faucet network.");
  return reader.request({ method: "sim_fundAccount", params: [selected.address, "2000000000000000000"] });
}

export async function signer(address) {
  const selected = current;
  if (!selected || selected.address.toLowerCase() !== address.toLowerCase()) throw Error("Selected account changed.");
  if (selected.chainId !== 61999) throw Error("Switch to Stable Studionet before writing.");
  if (!selected.provider) return selected.client;
  const provider = selected.provider;
  const [accounts, network] = await Promise.all([
    provider.request({ method: "eth_accounts" }), provider.request({ method: "eth_chainId" }),
  ]);
  if (current !== selected || accounts?.[0]?.toLowerCase() !== address.toLowerCase())
    throw Error("Selected account changed. Review the transaction again.");
  if (Number(network) !== 61999) throw Error("Wallet is on the wrong network.");
  return createClient({ chain: studionet, account: address, provider });
}
