import test from "node:test";
import assert from "node:assert/strict";
import { resolveNodeDecision } from "../src/workflow/approval-decision";

test("ANY approval advances immediately and cancels remaining approvers", () => {
  assert.deepEqual(resolveNodeDecision("ANY", "APPROVE", 2), {
    advance: true, reject: false, cancelPending: true, waitingForOthers: false
  });
});

test("ANY rejection waits while other approvers are pending", () => {
  assert.deepEqual(resolveNodeDecision("ANY", "REJECT", 1), {
    advance: false, reject: false, cancelPending: false, waitingForOthers: true
  });
});

test("ANY rejects only when all approvers have rejected", () => {
  assert.deepEqual(resolveNodeDecision("ANY", "REJECT", 0), {
    advance: true, reject: true, cancelPending: true, waitingForOthers: false
  });
});

test("ALL rejection fails the node immediately", () => {
  assert.deepEqual(resolveNodeDecision("ALL", "REJECT", 2), {
    advance: true, reject: true, cancelPending: true, waitingForOthers: false
  });
});

test("ALL approval waits for all other approvers", () => {
  assert.deepEqual(resolveNodeDecision("ALL", "APPROVE", 1), {
    advance: false, reject: false, cancelPending: false, waitingForOthers: true
  });
  assert.deepEqual(resolveNodeDecision("ALL", "APPROVE", 0), {
    advance: true, reject: false, cancelPending: false, waitingForOthers: false
  });
});

test("SERIAL approval or rejection completes the single-person node", () => {
  assert.equal(resolveNodeDecision("SERIAL", "APPROVE", 0).advance, true);
  assert.equal(resolveNodeDecision("SERIAL", "REJECT", 0).reject, true);
});
