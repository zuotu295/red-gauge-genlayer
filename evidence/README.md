# Stable Studionet verification

Chain 61999. The [deployed source check and finalized receipt log](verify-live.txt) use the official RPC. The [lint and SDK validation](genvm-lint.txt) are tied to the source digest in the [chain evidence](studionet-v2.json).

`counter-ready` fits the exact Letter maxima and reached DISPATCHED. `thick-envelope` differs by 1 mm in depth, reached HELD and retained depth as the only exceeded dimension. Attempts to release the held piece, repeat release and gauge from the wrong wallet produced real rejected transactions and unchanged applicable records.

| Step | Finalized execution | Explorer |
| --- | --- | --- |
| deployment | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0xf15d0f32e797703cfd1d7cf45067d17250a445adf6fd4589c761b755a93aba41) |
| counter-ready-lodge | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0x1fffe3af1bcc54378cb4a3a886b7cec6833331f29c17a4e28c10eb80b8b93357) |
| wrong-dispatcher | ERROR · DISPATCHER_REQUIRED | [Receipt](https://explorer-studio.genlayer.com/tx/0xfab8336e2540362a5edcc88161d4cbd2a760ea63bc6afad9e77ebbf5f1913171) |
| counter-ready-gauge | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0x5b3dbfc70ff9fb8af42dee4bd94db2606ed74b9a2098080982be94adbf6c68ce) |
| dispatch | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0x417d922a0895e7a00b377e2da0109f2e62215947ca3b1fed31fd86f21e699e01) |
| counter-ready-rejected-dispatch | ERROR · NOT_CLEARED | [Receipt](https://explorer-studio.genlayer.com/tx/0x4a66a95668f7e04ea5f9ca793c3e9c5e27dc10dfdcad5c808d138687afd1ffdd) |
| thick-envelope-lodge | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0x767a9d41c6bbc5dd48bca105b9ed31cb71cfe74f563887779736e8d7e8dca2ea) |
| thick-envelope-gauge | SUCCESS | [Receipt](https://explorer-studio.genlayer.com/tx/0x2ae9e8199cee0ffe9635a3e25f9608aa32f63abd85a192a9428e109d5ec5c60e) |
| thick-envelope-rejected-dispatch | ERROR · NOT_CLEARED | [Receipt](https://explorer-studio.genlayer.com/tx/0x9eb43c43881b5d0fb24157b125577e04b0fb50ccf23347b8878482711318cd6e) |

## Source change

The [initial source attempt](initial-source-attempt.json) used the Royal Mail Business Mail website. Its response to the validator fetch was HTTP 403, leaving the record LODGED. Both rejected rounds remain in [the initial receipt verification](initial-source-receipts.txt). The deployed version used for the app fetches the Post Office Royal Mail UK 1st Class specification page.

## Browser and wallet evidence

Chromium used two session-only Demo / Test Wallet accounts on a local preview to sign five real transactions for a dispatched and a held piece. The preview test relayed RPC requests to the official endpoint due to browser egress limits. The [browser transactions](browser-transactions.json) and [read-only verification](verify-browser.txt) show sender, finality and chain readback. MetaMask and OKX connection and signing paths are implemented through the SDK's EIP-1193 provider route. Physical mobile and real extension signing were not exercised.

[Desktop 1440 × 1000](desktop-1440.jpg) · [Narrow 390 × 844](narrow-390.jpg) · [Viewport assertions](layout-checks.jsonl). Both simulated viewports read finalized records, showed the held depth, and verified that comparison with the other format leaves the booked decision unchanged.
