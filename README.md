# Red Gauge

[Open the dispatch counter](https://zuotu295.github.io/red-gauge-genlayer/) · [Stable Studionet contract](https://explorer-studio.genlayer.com/address/0x68203b8DdB8fdE9b181Cc5DBEFa58A486c97f7b5) · [Verification](evidence/README.md)

Red Gauge is an internal dispatch handoff for small fulfilment teams. One packer seals a mailpiece's length, width, depth, mass and booked format, and names a dispatcher. Independent GenLayer validators read the Royal Mail source and agree on both published format vectors. The contract checks the booked format against that snapshot. Only the named dispatcher can release a cleared piece.

## At the counter

- **Visitor:** Open a dispatched or held record without a wallet. The red envelope silhouette overlays the published length and width limit. Separate readings cover depth and mass. Toggle the other format for comparison; it does not modify the decision.
- **Packer:** Connect MetaMask, OKX Wallet or a session-only Demo / Test Wallet. Measure the sealed piece in whole millimetres and grams, with dimensions ordered longest first. Choose Letter or Large Letter and enter a separate dispatcher address.
- **Dispatcher:** Switch to the named wallet, look up the reference under the packer's address, and request a format check. Review the results and release a cleared piece. For a held piece the packer can lodge a fresh reference after repacking or booking another format.

A downstream warehouse process can require the finalized handoff with `npm run --silent export:dispatch -- <packer> <reference>`. This command emits JSON only for DISPATCHED records.

Records are public; enter internal references only. Do not enter names, delivery addresses or tracking numbers.

## Consensus and limits

`LODGED → CLEARED → DISPATCHED` or `LODGED → HELD`. Each independent node fetches the [same Post Office · Royal Mail 1st Class page](https://www.postoffice.co.uk/mail/royalmail-uk-1st-class-delivery). Its parser requires the exact Letter and Large Letter rows, rejects missing or conflicting values, and compares the ordered length, width, depth and mass vectors. The contract applies inclusive limits and preserves the source and exceeded axes. A source exception or validator disagreement cannot release a piece.

The app checks declared physical maxima for the two ordinary Royal Mail UK 1st Class formats. It does not verify the packer's physical measurements, apply machine-readable requirements, determine mail eligibility, buy postage, track a parcel or assert that Royal Mail accepted it. The dispatch state is the internal handoff. A completed gauge preserves the observed snapshot for that job; new jobs fetch the current source.

## Reproduce

```sh
npm ci
npm test
npm run build
npm run verify:live
npm run verify:browser
GENVM_VERSION=v0.2.16 genvm-lint check contracts/red_gauge.py
```

The deployed source declares its exact SDK dependency. The lint log was recorded with genvm-linter 0.11.0. The verifiers check Stable Studionet (61999), official RPC source bytes, execution outcomes and latest-final records.

For a new acceptance deployment, use `STUDIO_SIGNERS=ephemeral npm run live` or set distinct funded `STUDIO_OWNER_KEY` and `STUDIO_DELEGATE_KEY` in the process environment. Browser Demo keys are generated and used only in the current session. Connect Wallet uses the selected injected wallet for external signatures. The app only persists public transaction hashes and the record keys that locate them.

## Transaction acceptance

The browser reports a write as successful only after the receipt is **FINALIZED**, its consensus result is **MAJORITY_AGREE**, and the leader execution result is **SUCCESS**. A finalized receipt without majority agreement is not treated as a successful state transition; the app attempts a latest-final state readback and asks the operator not to resubmit while the outcome remains unconfirmed. The receipt-gate unit tests run with `npm test`.

## Continuous checks

GitHub Actions runs the Python contract tests, browser receipt and wallet tests, production build, and pinned GenLayer contract lint/SDK validation on pushes to `main` and pull requests targeting `main`. Live Studionet transaction verification remains a separately invoked acceptance check because it depends on the public RPC and funded test accounts. On a successful push to `main` by `zuotu295`, the verified production artifact is published to the `gh-pages` branch.
