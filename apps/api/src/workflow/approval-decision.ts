export type ApprovalMode = "SERIAL" | "ALL" | "ANY";
export type ApprovalDecision = "APPROVE" | "REJECT";
export interface NodeDecisionResult {
  advance: boolean;
  reject: boolean;
  cancelPending: boolean;
  waitingForOthers: boolean;
}

/**
 * pendingAfterAction is the number of other pending tasks in the current node,
 * measured after the acting task has already been marked APPROVED/REJECTED.
 */
export function resolveNodeDecision(mode: ApprovalMode | undefined, decision: ApprovalDecision, pendingAfterAction: number): NodeDecisionResult {
  if (!Number.isInteger(pendingAfterAction) || pendingAfterAction < 0) {
    throw new Error("pendingAfterAction must be a non-negative integer");
  }
  const effectiveMode = mode || "SERIAL";
  if (effectiveMode === "ANY") {
    if (decision === "APPROVE") return { advance: true, reject: false, cancelPending: true, waitingForOthers: false };
    const reject = pendingAfterAction === 0;
    return { advance: reject, reject, cancelPending: reject, waitingForOthers: !reject };
  }
  if (effectiveMode === "ALL") {
    if (decision === "REJECT") return { advance: true, reject: true, cancelPending: true, waitingForOthers: false };
    const advance = pendingAfterAction === 0;
    return { advance, reject: false, cancelPending: false, waitingForOthers: !advance };
  }
  return {
    advance: true,
    reject: decision === "REJECT",
    cancelPending: decision === "REJECT",
    waitingForOthers: false
  };
}
