import { jest } from "@jest/globals";
import { recordQaLifecycleTransition } from "./qa-recording-store.js";
import type { Prisma } from "@prisma/client";
const id = "00000000-0000-4000-8000-000000000001";
function fixture(phase: string, egressId: string | null, startOutcomePending: boolean) {
  const query = jest.fn(async (..._args: unknown[]) => [{ phase, egressId, startOutcomePending }]);
  const execute = jest.fn(async (..._args: unknown[]) => 1);
  const tx = { $queryRaw: query, $executeRaw: execute } as unknown as Prisma.TransactionClient;
  return { tx, query, execute };
}
describe("QA recording durable transition store", () => {
  it("never writes a start while disabled, even if caller says eligible", async () => {
    const f = fixture("IDLE", null, false);
    await expect(recordQaLifecycleTransition(f.tx, id, {type:"REQUEST_START",eligible:true})).resolves.toMatchObject({phase:"IDLE"});
    expect(f.query).not.toHaveBeenCalled();
    expect(f.execute).not.toHaveBeenCalled();
  });
  it("locks job and persists stop intent and outbox on same supplied transaction", async () => {
    const f = fixture("RECORDING","e",false);
    await expect(recordQaLifecycleTransition(f.tx, id, {type:"REVOKE_OR_END"})).resolves.toMatchObject({phase:"STOPPING",egressId:"e"});
    expect(f.execute).toHaveBeenCalledTimes(3);
    expect(String(f.query.mock.calls[0]?.[0])).toContain("FOR UPDATE");
    expect(f.execute.mock.calls[1]).toContain("STOPPING");
    expect(f.execute.mock.calls[2]).toContain("STOP");
    expect(f.execute.mock.calls[2]).toContain("e");
  });
  it("creates reconcile command for pending start on withdrawal", async () => {
    const f = fixture("STARTING",null,true);
    await expect(recordQaLifecycleTransition(f.tx, id, {type:"REVOKE_OR_END"})).resolves.toMatchObject({phase:"STOPPING",startOutcomePending:true});
    expect(f.execute.mock.calls[2]).toContain("RECONCILE_ROOM");
  });
  it("does not insert command if state update fails", async () => {
    const f = fixture("RECORDING","e",false);
    f.execute.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    await expect(recordQaLifecycleTransition(f.tx, id, {type:"REVOKE_OR_END"})).rejects.toThrow("update failed");
    expect(f.execute).toHaveBeenCalledTimes(2);
  });
});
