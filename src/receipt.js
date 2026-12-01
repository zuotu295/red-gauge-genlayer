export function inspectReceipt(receipt) {
  const status = receipt?.statusName ?? receipt?.status_name ??
    (receipt?.status === 7 || receipt?.status === "FINALIZED" ? "FINALIZED" : "UNKNOWN");
  const leaderReceipts = [receipt?.consensus_data?.leader_receipt].flat();
  const leader = leaderReceipts.find(item => item?.mode === "leader") ?? leaderReceipts[0] ?? null;
  return {
    finalized: status === "FINALIZED",
    consensus: receipt?.result_name ?? "UNKNOWN",
    execution: leader?.execution_result ?? "UNKNOWN",
    leader,
  };
}
