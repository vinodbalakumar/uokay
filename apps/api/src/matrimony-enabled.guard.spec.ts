import { ServiceUnavailableException } from "@nestjs/common";
import { configuration } from "./config.js";
import { MatrimonyEnabledGuard } from "./matrimony-enabled.guard.js";

describe("MatrimonyEnabledGuard", () => {
  const guard = new MatrimonyEnabledGuard();

  it("keeps Matrimony disabled unless the backend feature flag is enabled", () => {
    const previous = configuration.matrimonyEnabled;
    try {
      configuration.matrimonyEnabled = false;
      expect(() => guard.canActivate()).toThrow(ServiceUnavailableException);
      configuration.matrimonyEnabled = true;
      expect(guard.canActivate()).toBe(true);
    } finally {
      configuration.matrimonyEnabled = previous;
    }
  });
});
