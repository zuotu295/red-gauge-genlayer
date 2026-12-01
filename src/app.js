import "./style.css";
import { getAddress, isAddress } from "viem";
import * as wallet from "./wallet.js";
import config from "./deployment.json";
import { inspectReceipt } from "./receipt.js";

const $ = (id) => document.getElementById(id);
const dialog = $("dialog");
const body = $("body");
const address = config.address;
const referencePattern = /^[a-z0-9-]{1,48}$/;
const storageKey = "red-gauge:" + address;
const reasons = {
  DISPATCHER_REQUIRED: "Only the named dispatcher can advance this mailpiece.",
  NOT_LODGED: "The mailpiece already has a gauge decision.",
  NOT_CLEARED: "Only a cleared mailpiece can be released.",
  SOURCE_UNAVAILABLE: "The Post Office specification could not be fetched. Retry when it is available.",
  SOURCE_FORMAT_UNAVAILABLE: "The published format limits could not be read. Retry the check.",
  REFERENCE_USED: "This reference already exists in your packer register.",
};
let current;
let compareOther = false;
let busy = false;
let readSequence = 0;
const needsReadback = new Set();

function escape(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}
function hashes() {
  try { return JSON.parse(localStorage.getItem(storageKey) ?? "{}"); }
  catch { return {}; }
}
function remember(job, hash) {
  if (!job || !hash) return;
  const key = job.packer.toLowerCase() + ":" + job.reference;
  try { localStorage.setItem(storageKey, JSON.stringify({ ...hashes(), [key]: hash })); }
  catch { /* transaction remains visible in this session */ }
}
function txLink(hash, label = "Explorer ↗") {
  return /^0x[0-9a-f]{64}$/i.test(hash ?? "")
    ? `<a href="${wallet.explorer}/tx/${hash}" target="_blank" rel="noreferrer">${label}</a>` : "";
}
function feedback(message, hash) {
  $("feedback").innerHTML = escape(message) + (hash ? " " + txLink(hash) : "");
}
function modal(title, html) {
  $("dialog-title").textContent = title;
  body.innerHTML = html;
  if (!dialog.open) dialog.showModal();
}
function dialogError(error) {
  body.querySelector(".error")?.remove();
  const p = document.createElement("p");
  p.className = "error";
  p.setAttribute("role", "alert");
  p.textContent = error.shortMessage || error.message;
  body.append(p);
}
function identity() {
  const selected = wallet.session();
  $("wallet").textContent = selected
    ? selected.name.split(" · ")[0] + " · " + selected.address.slice(0, 6) : "Connect Wallet";
  render();
}
function showWallet() {
  const selected = wallet.session();
  const choices = wallet.wallets();
  modal("Wallets", `
    ${selected ? `<p>${escape(selected.name)}</p><p class="address">${escape(selected.address)}</p>
      <p>Network ${selected.chainId === 61999 ? "Stable Studionet (61999)" : escape(selected.chainId)}</p>
      <p>Balance <span id="balance">Reading…</span></p>` : "<p>Connect a wallet to sign dispatch operations.</p>"}
    <div class="actions">
    ${choices.map((row, index) => `<button data-wallet="${index}">${escape(row.name)}</button>`).join("")}
    </div>
    ${choices.length ? "" : "<p>Install MetaMask or OKX Wallet to connect an extension.</p>"}
    <h3>Demo / Test Wallet</h3><p>Session-only keys. Save addresses before refreshing.</p>
    <div class="actions">
      <button id="packer-wallet">${wallet.demoNames().includes("Packer") ? "Switch to" : "Create"} editor</button>
      <button id="dispatcher-wallet">${wallet.demoNames().includes("Dispatcher") ? "Switch to" : "Create"} operator</button>
      <button id="reset-wallets">Reset demo wallets</button>
      ${selected?.mode === "demo" ? '<button id="fund-wallet">Fund with test GEN</button>' : ""}
      ${selected ? '<button id="disconnect">Disconnect</button>' : ""}
      ${selected?.mode === "external" && selected.chainId !== 61999 ? '<button id="switch-network">Switch to Studionet</button>' : ""}
    </div>`);
  if (selected) wallet.balance(selected.address).then(value => {
    if (wallet.session() === selected && $("balance")) $("balance").textContent = value + " GEN";
  }).catch(() => { if ($("balance")) $("balance").textContent = "Unavailable"; });
  function bind(id, action) {
    if (!$(id)) return;
    $(id).onclick = async (event) => {
      event.currentTarget.disabled = true;
      try { await action(); identity(); showWallet(); }
      catch (error) { dialogError(error); if ($(id)) $(id).disabled = false; }
    };
  }
  choices.forEach((row, index) => {
    body.querySelector(`[data-wallet="${index}"]`).id = "wallet-option-" + index;
    bind("wallet-option-" + index, () => wallet.connectExternal(row, () => {
      identity();
      if ($("reset-wallets")) showWallet();
    }));
  });
  bind("packer-wallet", () => wallet.useDemo("Packer"));
  bind("dispatcher-wallet", () => wallet.useDemo("Dispatcher"));
  bind("disconnect", wallet.disconnect);
  bind("reset-wallets", () => {
    if (window.confirm("Forget demo signing keys? Their chain records remain public.")) wallet.resetDemos();
  });
  bind("switch-network", wallet.switchNetwork);
  bind("fund-wallet", wallet.fundDemo);
}
function confirm(method, args, job, title) {
  const selected = wallet.session();
  if (!selected) return showWallet();
  if (selected.chainId !== 61999) return showWallet();
  const signerAddress = selected.address;
  modal("Review signature", `<p>${escape(title)}</p><p class="address">${escape(signerAddress)}</p>
    <p>Stable Studionet · 61999 · ${escape(selected.name)}</p>
    <p>Zero transferred value. Test GEN consensus fees apply.</p>
    <button id="send" class="primary">Confirm and sign</button>`);
  $("send").onclick = async () => {
    if (busy) return;
    busy = true; render();
    const send = $("send");
    send.disabled = true;
    let hash;
    let finalizedSuccess = false;
    try {
      if (wallet.session() !== selected) throw Error("Wallet changed. Review the transaction again.");
      if (Number(await wallet.reader.getChainId()) !== 61999) throw Error("Unexpected RPC network.");
      const fees = await wallet.reader.estimateTransactionFees();
      if (fees.feeValue > 200000000000000000n) throw Error("Consensus fee exceeds 0.2 test GEN.");
      const client = await wallet.signer(signerAddress);
      feedback("Waiting for signature…");
      send.textContent = "Waiting for signature…";
      hash = await client.writeContract({ address, functionName: method, args, fees, value: 0n, leaderOnly: false });
      needsReadback.add(job.packer.toLowerCase() + ":" + job.reference);
      remember(job, hash);
      if ($("send") === send) dialog.close();
      $("counter").scrollIntoView({ block: "start" });
      feedback("Submitted. Waiting for consensus and finalization…", hash);
      const receipt = await wallet.reader.waitForTransactionReceipt({ hash, status: "FINALIZED", interval: 4000, retries: 100 });
      const outcome = inspectReceipt(receipt);
      if (!outcome.finalized)
        throw Error("Transaction finalization could not be confirmed.");
      if (outcome.consensus !== "MAJORITY_AGREE") {
        const refreshed = await load(job.packer, job.reference, true);
        feedback(
          refreshed
            ? `Finalized · ${outcome.consensus}. MAJORITY_AGREE was not reached; latest chain state reloaded. No successful transition is reported.`
            : `Finalized · ${outcome.consensus}. MAJORITY_AGREE was not reached; latest chain state could not be confirmed. Do not resubmit yet.`,
          hash,
        );
        return;
      }
      if (outcome.execution !== "SUCCESS") {
        needsReadback.delete(job.packer.toLowerCase() + ":" + job.reference);
        const code = outcome.leader?.result?.payload?.readable ?? outcome.leader?.result?.payload;
        feedback("Finalized · execution failed. " + (reasons[code] || "Inspect the transaction for its reason."), hash);
        return;
      }
      finalizedSuccess = true;
      feedback("Finalized · success. Reading chain state…", hash);
      const loaded = await load(job.packer, job.reference, true);
      feedback(loaded ? "Finalized · success. Chain state refreshed." :
        "Finalized · success. Readback failed. Use Find a record to reload; do not submit again.", hash);
    } catch(error) {
      const message = finalizedSuccess ? "Execution succeeded. Reload the latest state."
        : hash ? "Outcome unconfirmed. Check the transaction before trying again."
          : error.shortMessage || error.message;
      feedback(message, hash);
      if ($("send") === send) dialogError(Error(message));
    } finally {
      busy = false;
      if ($("send") === send) { send.disabled = Boolean(hash); send.textContent = "Confirm and sign"; }
      render();
    }
  };
}

const labels = ["Length", "Width", "Depth", "Mass"];
const label = (tier) => tier === "LETTER" ? "Letter" : "Large Letter";

function render() {
  if (!current) return;
  const row = current;
  const key = row.packer.toLowerCase() + ":" + row.reference;
  const selected = wallet.session();
  const assigned = selected?.address.toLowerCase() === row.dispatcher;
  const act = row.state === "LODGED" ? ["gauge", "Verify Royal Mail limits"]
    : row.state === "CLEARED" ? ["dispatch", "Release to dispatch"] : null;
  const tier = compareOther ? row.tier === "LETTER" ? "LARGE_LETTER" : "LETTER" : row.tier;
  const limits = row.limits?.[tier];
  $("toggle").hidden = !limits;
  $("toggle").textContent = compareOther ? "View agreed format" : "Compare other format";
  $("toggle").setAttribute("aria-pressed", String(compareOther));
  if (limits) {
    const ratio = 80 / Math.max(limits[0], row.actual[0]);
    const height = 64 / Math.max(limits[1], row.actual[1]);
    const rect = ([l,w]) => `width:${l * ratio}%;height:${w * height}%`;
    $("plate").innerHTML = `<div class="outline" style="${rect(limits)}" aria-hidden="true"></div>
      <div class="piece" style="${rect(row.actual)}" aria-hidden="true"></div>
      <p class="plate-label">${escape(label(tier))} ${compareOther ? "· comparison only" : "· agreed limits"}</p>`;
    $("scales").innerHTML = labels.map((name,i) => `<div class="scale ${row.actual[i]>limits[i]?"over":""}">${name}
      <strong>${escape(row.actual[i])} / ${escape(limits[i])} ${i===3?"g":"mm"}</strong></div>`).join("");
  } else {
    $("plate").innerHTML = "<p>The measurements are sealed. The assigned dispatcher can request the format check.</p>";
    $("scales").innerHTML = "";
  }
  const sample = config.cases.find(example => example.packer === row.packer && example.reference === row.reference);
  const note = {
    LODGED: "Awaiting the assigned dispatcher's verification.",
    CLEARED: "All declared measurements fit. The assigned dispatcher can release this mailpiece.",
    DISPATCHED: "The assigned dispatcher released this mailpiece for handoff.",
    HELD: "The agreed format was exceeded on " + (row.exceeded?.join(", ") ?? "a measurement") + ". Repack or lodge a new reference with another format.",
  };
  const share = new URL(location.href);
  share.search = new URLSearchParams({packer:row.packer, ref:row.reference});
  share.hash = "counter";
  $("record").innerHTML = `<h3>${escape(row.reference)}</h3><p class="stamp">${escape(row.state)}</p>
    <p>${escape(note[row.state])}</p><dl><dt>Booked format</dt><dd>${label(row.tier)}</dd>
    <dt>Sealed measurements</dt><dd>${escape(row.actual.slice(0,3).join(" × "))} mm · ${escape(row.actual[3])} g</dd>
    <dt>Packer</dt><dd>${escape(row.packer)}</dd><dt>Assigned dispatcher</dt><dd>${escape(row.dispatcher)}</dd>
    ${limits ? '<dt>Verification source</dt><dd><a href="https://www.postoffice.co.uk/mail/royalmail-uk-1st-class-delivery" target="_blank" rel="noreferrer">Post Office · Royal Mail 1st Class ↗</a></dd>' : ""}</dl>
    <div class="actions">
    ${act && assigned ? `<button id="advance" class="primary" ${busy || needsReadback.has(key) || selected.chainId !== 61999 ? "disabled" : ""}>${act[1]}</button>` : ""}
    ${row.state === "DISPATCHED" ? '<button id="export" class="primary">Download dispatch slip</button>' : ""}
    <button id="reload" ${busy?"disabled":""}>Read latest state</button>
    <a href="${escape(share.href)}">Record link</a>
    ${txLink(hashes()[key] || sample?.hash, "Transaction ↗")}</div>
    ${act && !assigned ? "<p>Only the assigned dispatcher can advance this record.</p>" : ""}
    ${act && assigned && selected.chainId !== 61999 ? "<p>Switch to Stable Studionet to continue.</p>" : ""}`;
  if ($("export")) $("export").onclick = () => {
    const file = new Blob([JSON.stringify({chainId:61999,contract:address,record:row},null,2)],
      {type:"application/json"});
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = row.reference + "-dispatch.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $("reload").onclick = () => load(row.packer, row.reference);
  if ($("advance")) $("advance").onclick = () => confirm(act[0], [row.packer,row.reference],row,act[1]);
}

async function load(packer, ref, quiet = false) {
  const id = ++readSequence;
  if (!quiet) feedback("Reading latest finalized record…");
  try {
    if (!isAddress(packer) || !referencePattern.test(ref)) throw Error("Enter a valid packer address and reference.");
    if (!isAddress(address ?? "")) throw Error("Contract deployment unavailable.");
    const value = await wallet.reader.readContract({
      address, functionName:"get_consignment", args:[getAddress(packer.toLowerCase()),ref],
      transactionHashVariant:"latest-final",
    });
    if (id !== readSequence) return false;
    if (!value) throw Error("No finalized record found for that address and reference.");
    current = JSON.parse(value);
    needsReadback.delete(current.packer + ":" + current.reference);
    compareOther = false;
    render();
    if (!quiet) feedback("Finalized mailpiece loaded.");
    return true;
  } catch (error) {
    if (!quiet && id === readSequence) feedback(error.shortMessage || error.message);
    return false;
  }
}

function lodge() {
  if (!wallet.session()) return showWallet();
  modal("Lodge a mailpiece", `<form id="form">
    <label>Reference<input name="ref" pattern="[a-z0-9\\-]{1,48}" required placeholder="daily-counter-01"></label>
    <label>Assigned dispatcher<input name="dispatcher" required placeholder="0x…"></label>
    <label>Booked format<select name="tier"><option value="LETTER">Letter</option><option value="LARGE_LETTER">Large Letter</option></select></label>
    <div class="dimensions">${["Length","Width","Depth","Mass"].map((name,i)=>`<label>${name} (${i===3?"g":"mm"})<input name="m${i}" type="number" min="1" max="10000" required></label>`).join("")}</div>
    <button class="primary">Review lodgement</button>
  </form>`);
  $("form").onsubmit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const packer = wallet.session()?.address;
    const reference = String(form.get("ref")).trim();
    const dispatcher = String(form.get("dispatcher")).trim();
    const actual = [0,1,2,3].map((i)=>Number(form.get("m"+i)));
    if (!packer || !isAddress(dispatcher) || dispatcher.toLowerCase() === packer.toLowerCase() || !referencePattern.test(reference))
      return dialogError(Error("Enter a reference and an address different from the packer."));
    if (actual[0] < actual[1] || actual[1] < actual[2]) return dialogError(Error("Order dimensions from longest to shortest."));
    confirm("lodge",[reference,dispatcher,form.get("tier"),...actual],{packer,reference},"Lodge " + reference);
  };
}

function find() {
  const recent = Object.keys(hashes()).slice(-8).reverse();
  modal("Find a record", `<form id="find-form"><label>Packer address<input name="packer" required value="${escape(current?.packer ?? "")}"></label>
    <label>Reference<input name="ref" required value="${escape(current?.reference ?? "")}"></label><button class="primary">Read finalized record</button></form>
    ${recent.length ? `<p>Recent records</p><div class="actions">${recent.map((key,i)=>`<button data-recent="${i}">${escape(key.split(":")[1])}</button>`).join("")}</div>`:""}`);
  function open(packer,ref){ dialog.close(); load(packer.trim(),ref.trim()); }
  $("find-form").onsubmit = (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    open(String(form.get("packer")),String(form.get("ref")));
  };
  body.querySelectorAll("[data-recent]").forEach(button => {
    button.onclick = () => open(...recent[Number(button.dataset.recent)].split(":"));
  });
}

$("wallet").onclick = showWallet;
$("close").onclick = () => dialog.close();
$("lodge").onclick = lodge;
$("find").onclick = find;
$("toggle").onclick = () => { compareOther = !compareOther; render(); };
for (const kind of ["pass","fail"]) {
  const sample = config.cases.find(record => record.kind === kind);
  $(kind).disabled = !sample;
  if (sample) $(kind).onclick = () => load(sample.packer,sample.reference);
}
const params = new URL(location.href).searchParams;
const first = config.cases.find(example => example.kind === "pass");
if (params.has("packer") && params.has("ref")) load(params.get("packer"),params.get("ref"));
else if (first) load(first.packer,first.reference);
