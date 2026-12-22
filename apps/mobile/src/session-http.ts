type RenewedAccess = { accessToken: string };

/** Run the mobile API's single 401 -> refresh -> retry path. */
export async function fetchWithSessionRefresh(
  fetchWithToken: (accessToken?: string) => Promise<Response>,
  accessToken: string | undefined,
  refreshSession: () => Promise<RenewedAccess | null>,
  canRefresh = true,
): Promise<Response> {
  let response = await fetchWithToken(accessToken);
  if (response.status === 401 && accessToken && canRefresh) {
    const renewed = await refreshSession();
    if (renewed) response = await fetchWithToken(renewed.accessToken);
  }
  return response;
}
