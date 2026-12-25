import { initialQaRecordingJob as initial, transitionQaRecordingJob as step } from "./qa-recording-lifecycle.js";

describe("QA recording lifecycle: fail-closed and one intent per call", () => {
  it("does not start when not eligible; deduplicates repeated requests; does not restart after end", () => {
    expect(step(initial, {type:"REQUEST_START", eligible:false}).commands).toEqual([]);
    const reserved = step(initial, {type:"REQUEST_START", eligible:true});
    expect(reserved.commands).toEqual([{kind:"START_ONCE"}]);
    expect(step(reserved.job, {type:"REQUEST_START", eligible:true}).commands).toEqual([]);
    const ended = step(initial, {type:"REVOKE_OR_END"}).job;
    expect(step(ended, {type:"REQUEST_START", eligible:true}).commands).toEqual([]);
  });
  it("OFF/withdrawal during start stops a late Egress job and waits for confirmation", () => {
    const reserved = step(initial, {type:"REQUEST_START", eligible:true}).job;
    const off = step(reserved, {type:"REVOKE_OR_END"});
    expect(off.job.phase).toBe("STOPPING");
    expect(off.commands).toEqual([{kind:"RECONCILE_ROOM"}]);
    const late = step(off.job, {type:"START_CONFIRMED", egressId:"e"});
    expect(late.job.phase).toBe("STOPPING");
    expect(late.commands).toEqual([{kind:"STOP", egressId:"e"}]);
    expect(step(late.job, {type:"PROVIDER_TERMINAL", egressId:"wrong"}).job.phase).toBe("STOPPING");
    expect(step(late.job, {type:"PROVIDER_TERMINAL", egressId:"e"}).job.phase).toBe("STOPPED");
  });
  it("OFF/withdrawal during recording requests stop, repeated stop remains idempotent", () => {
    const reserved = step(initial, {type:"REQUEST_START", eligible:true}).job;
    const recording = step(reserved, {type:"START_CONFIRMED", egressId:"e"}).job;
    expect(recording.phase).toBe("RECORDING");
    const off = step(recording, {type:"REVOKE_OR_END"});
    expect(off.commands).toEqual([{kind:"STOP",egressId:"e"}]);
    expect(step(off.job, {type:"REVOKE_OR_END"})).toEqual(off);
  });
  it("uncertain start is not retried; discovered jobs are stopped", () => {
    const reserved = step(initial, {type:"REQUEST_START", eligible:true}).job;
    const uncertain = step(reserved, {type:"START_UNCERTAIN"});
    expect(uncertain.job).toMatchObject({phase:"STOPPING", startOutcomePending:true});
    expect(uncertain.commands).toEqual([{kind:"RECONCILE_ROOM"}]);
    expect(step(uncertain.job, {type:"REQUEST_START", eligible:true}).commands).toEqual([]);
    expect(step(uncertain.job, {type:"PROVIDER_ACTIVE", egressId:"e"}).commands).toEqual([{kind:"STOP",egressId:"e"}]);
  });
  it("duplicate provider jobs trigger stop for both and room reconciliation", () => {
    const reserved = step(initial, {type:"REQUEST_START", eligible:true}).job;
    const active = step(reserved, {type:"START_CONFIRMED", egressId:"e"}).job;
    const duplicate = step(active, {type:"PROVIDER_ACTIVE", egressId:"other"});
    expect(duplicate.job).toMatchObject({phase:"STOPPING", startOutcomePending:true});
    expect(duplicate.commands).toEqual([{kind:"STOP",egressId:"e"},{kind:"STOP",egressId:"other"},{kind:"RECONCILE_ROOM"}]);
    expect(step(duplicate.job, {type:"PROVIDER_TERMINAL",egressId:"e"}).job.phase).toBe("STOPPING");
  });
});
