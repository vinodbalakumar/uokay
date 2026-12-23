import { API_ROUTES } from "@uokay/contracts";

export function setPrivateQaVideoNoCache(requestPath: string, setHeader: (name: string, value: string) => void): boolean {
  const path = (requestPath.split("?", 1)[0] ?? "").replace(/^\/+/, "");
  const routeMarker = `/${API_ROUTES.spinQaVideo.split("/").slice(-3).join("/")}`;
  const relativeMarker = routeMarker.slice(1);
  const isPrivateVideoRoute = path === relativeMarker || path.startsWith(`${relativeMarker}/`) || path.endsWith(routeMarker) || path.includes(`${routeMarker}/`);
  if (!isPrivateVideoRoute) return false;
  setHeader("Cache-Control", "private, no-store, no-cache, max-age=0, must-revalidate");
  setHeader("Pragma", "no-cache");
  return true;
}
