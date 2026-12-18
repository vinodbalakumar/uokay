import { CanActivate, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { configuration } from "./config.js";

@Injectable()
export class MatrimonyEnabledGuard implements CanActivate {
  canActivate(): boolean {
    if (!configuration.matrimonyEnabled) {
      throw new ServiceUnavailableException({ code: "FEATURE_DISABLED", message: "Matrimony is coming soon." });
    }
    return true;
  }
}
