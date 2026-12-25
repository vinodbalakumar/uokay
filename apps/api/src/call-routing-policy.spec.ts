import { callRoutingStatus, canManageCallRouting, defaultCallProvider, routingSelectionDecision, usableCallProvider, newCallProvider, compatibleOneToOneProvider, P2P_PROTOCOL } from "./call-routing-policy.js";

const configured = { qaPairOnly: false, liveKitConfigured: true, explicitRooms: true };

describe("call routing capability", () => {
  it("is accessible only to ADMIN", () => {
    expect(canManageCallRouting("ADMIN")).toBe(true);
    for (const role of ["MODERATOR", "SUPPORT", ""]) expect(canManageCallRouting(role)).toBe(false);
  });
  it("preserves existing LiveKit defaults and dedicated QA isolation", () => {
    expect(defaultCallProvider(configured)).toBe("LIVEKIT_LOCAL");
    expect(defaultCallProvider({ ...configured, qaPairOnly: true })).toBe("LOCAL_SIMULATION");
    expect(defaultCallProvider({ ...configured, explicitRooms: false })).toBe("LOCAL_SIMULATION");
    expect(defaultCallProvider({ ...configured, liveKitConfigured: false })).toBe("LOCAL_SIMULATION");
    expect(callRoutingStatus({ ...configured, qaPairOnly: true }).liveKitScope).toBe("QA_PAIR_ONLY");
    expect(callRoutingStatus({ ...configured, qaPairOnly: true, liveKitConfigured: false }).liveKitScope).toBe("UNAVAILABLE");
  });
  it("rejects P2P and invalid input without changing existing routes", () => {
    for (const config of [configured, { ...configured, liveKitConfigured: false }]) {
      expect(routingSelectionDecision("P2P", config)).toBe("P2P_NOT_READY");
      expect(callRoutingStatus(config)).toMatchObject({ selectedRoute: "LIVEKIT", p2pReady: false, canChangeRoute: false });
      expect(routingSelectionDecision(null, config)).toBe("INVALID");
    }
    expect(routingSelectionDecision("LIVEKIT", configured)).toBe("UNCHANGED");
    expect(routingSelectionDecision("LIVEKIT", { ...configured, liveKitConfigured: false })).toBe("LIVEKIT_UNAVAILABLE");
  });
});

describe("fail closed call transports", () => {
  it("allows signaling-only states solely in isolated test process policy", () => {
    expect(usableCallProvider("LOCAL_SIMULATION",false)).toBe(false);
    expect(usableCallProvider("LOCAL_SIMULATION",true)).toBe(true);
    expect(usableCallProvider("LIVEKIT_LOCAL",false)).toBe(true);
    expect(usableCallProvider("P2P",true)).toBe(false);
  });
});

describe("persisted selection decisions", () => {
  it("can enable P2P only with readiness and fail closed without silent LiveKit fallback", () => {
    expect(newCallProvider("P2P", configured)).toBe("P2P_UNAVAILABLE");
    expect(newCallProvider("P2P", {...configured,p2pReady:true})).toBe("P2P");
    expect(routingSelectionDecision("P2P",{...configured,p2pReady:true},"LIVEKIT")).toBe("CHANGE");
    expect(routingSelectionDecision("P2P",{...configured,p2pReady:true},"P2P")).toBe("UNCHANGED");
    expect(routingSelectionDecision("LIVEKIT", {...configured,liveKitConfigured:false}, "P2P")).toBe("CHANGE");
    expect(usableCallProvider("P2P",false,true)).toBe(true);
    expect(usableCallProvider("P2P",false,false)).toBe(false);
  });
});

describe("mixed app releases remain compatible", () => {
  const ready = {...configured,p2pReady:true};
  it("routes an old/old or mixed pair over explicitly available LiveKit despite a selected P2P preference", () => {
    const legacy = undefined;
    for(const [a,b] of [[legacy,legacy],[P2P_PROTOCOL,legacy],[legacy,P2P_PROTOCOL],[P2P_PROTOCOL,"FUTURE_PROTOCOL"]]){
      expect(compatibleOneToOneProvider("P2P",ready,"LIVEKIT_LOCAL",a,b)).toBe("LIVEKIT_LOCAL");
    }
  });
  it("allows P2P only when both verified sessions advertise the exact supported protocol", () => {
    expect(compatibleOneToOneProvider("P2P",ready,"LIVEKIT_LOCAL",P2P_PROTOCOL,P2P_PROTOCOL)).toBe("P2P");
    expect(compatibleOneToOneProvider("LIVEKIT",ready,"LIVEKIT_LOCAL",P2P_PROTOCOL,P2P_PROTOCOL)).toBe("LIVEKIT_LOCAL");
    expect(compatibleOneToOneProvider("P2P",ready,"LOCAL_SIMULATION",P2P_PROTOCOL,undefined)).toBe("P2P_UNAVAILABLE");
    expect(compatibleOneToOneProvider("P2P",configured,"LIVEKIT_LOCAL",P2P_PROTOCOL,P2P_PROTOCOL)).toBe("P2P_UNAVAILABLE");
  });
});