import { jest } from "@jest/globals";
import type { Prisma } from "@prisma/client";
import { affirmQaCallRecording, withdrawQaCallRecording } from "./qa-recording-affirmation-store.js";
import { CALL_RECORDING_CONSENT_VERSION, CALL_RECORDING_CONSENT_PURPOSE } from "./call-recording-policy.js";
const actor = { sub:"00000000-0000-4000-8000-000000000001", sid:"00000000-0000-4000-8000-000000000002", typ:"user" as const };
const callId = "00000000-0000-4000-8000-000000000003";

describe("QA recording per-call affirmation store", () => {
  it("cannot persist consent or enable recording from client input while runtime is unready", async () => {
    const query = jest.fn();
    const execute = jest.fn();
    await expect(affirmQaCallRecording({$queryRaw:query,$executeRaw:execute} as unknown as Prisma.TransactionClient, actor, callId,
      {version:CALL_RECORDING_CONSENT_VERSION,purpose:CALL_RECORDING_CONSENT_PURPOSE,indicatorAcknowledged:true})).rejects.toMatchObject({status:409});
    expect(query).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });
  it("rejects withdrawal against an unrelated call before any write", async () => {
    const query = jest.fn(async (..._args:unknown[]) => []);
    const execute = jest.fn();
    await expect(withdrawQaCallRecording({$queryRaw:query,$executeRaw:execute} as unknown as Prisma.TransactionClient, actor, callId)).rejects.toMatchObject({status:403});
    expect(query.mock.calls[1]).toContain(actor.sub);
    expect(execute).not.toHaveBeenCalled();
  });
  it("withdrawal updates only authenticated user's affirmation and persists stop intent", async () => {
    const query = jest.fn<(...args:unknown[])=>Promise<unknown[]>>()
      .mockResolvedValueOnce([{id:1}]).mockResolvedValueOnce([{id:callId}])
      .mockResolvedValueOnce([{phase:"RECORDING",egressId:"e",startOutcomePending:false}]);
    const execute = jest.fn(async (..._args: unknown[]) => 1);
    await withdrawQaCallRecording({$queryRaw:query,$executeRaw:execute} as unknown as Prisma.TransactionClient, actor, callId);
    expect(execute.mock.calls[0]).toContain(actor.sub);
    expect(execute.mock.calls[0]).toContain(callId);
    expect(execute.mock.calls.some(args=>args.includes("STOPPING"))).toBe(true);
    expect(execute.mock.calls.some(args=>args.includes("STOP"))).toBe(true);
  });
});
