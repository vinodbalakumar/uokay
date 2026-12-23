import { API_ROUTES } from "@uokay/contracts";

export function setPrivateQaVideoNoCache(requestPath: string, setHeader: (name: string, value: string) => void): boolean {
  const path = requestPath.split("?", 1)[0] ?? "";
  if (path !== API_ROUTES.spinQaVideo && !path.startsWith(`${API_ROUTES.spinQaVideo}/`)) return false;
  setHeader("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
  setHeader("Pragma", "no-cache");
  return true;
}
