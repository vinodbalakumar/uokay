import React, { useEffect, useState } from "react";
import { AppState, StyleSheet, Text as NativeText, View } from "react-native";
import { type AuthSession, type SpinSponsoredBanner, uniqueSpinSponsoredBanners } from "@uokay/contracts";
import { LocalizedText as Text } from "./localization";
import { getQaSpinSponsoredBanners } from "./services/api";
import { qaAdsBuild } from "./spin-qa-ad";
import { colors, radius } from "./theme";

// No fallback copy, fake customer, tracking pixel, click or monetary claim.
// Only the existing authenticated first-party API can supply the two slots.
export function useSpinSponsoredBanners(session?: AuthSession | null) {
  const [loaded, setLoaded] = useState<{ userId: string; banners: SpinSponsoredBanner[] } | null>(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const user = session;
    let generation = 0;
    let mounted = true;
    setLoaded(null);
    if (!user || !qaAdsBuild) return;
    const account = user;
    async function refresh() {
      const request = ++generation;
      if (!mounted || AppState.currentState !== "active") return;
      // Hide stale campaigns immediately if the source becomes unavailable.
      setLoaded(null);
      try {
        const result = await getQaSpinSponsoredBanners(account);
        const at = Date.now();
        if (mounted && request === generation && AppState.currentState === "active") {
          setNow(at);
          setLoaded({ userId: account.user.id, banners: uniqueSpinSponsoredBanners(result, at) });
        }
      } catch { /* absent or unauthorized campaigns remain hidden */ }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 60_000);

    const state = AppState.addEventListener("change", next => {
      ++generation; setLoaded(null);
      if (next === "active") void refresh();
    });
    return () => { mounted = false; ++generation; clearInterval(timer); state.remove(); };
  }, [session?.user.id]);
  useEffect(() => {
    if (!loaded) return;
    const deadline = Math.min(...loaded.banners.map(banner => Date.parse(banner.expiresAt)).filter(expiry => expiry > now));
    if (!Number.isFinite(deadline)) return;
    const expiry = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(60_000, deadline - Date.now())));
    return () => clearTimeout(expiry);
  }, [loaded, now]);
  if (!qaAdsBuild || !loaded || !session || loaded.userId !== session.user.id) return [];
  return loaded.banners.filter(banner => Date.parse(banner.expiresAt) > Math.max(now, Date.now()));
}

export function SpinSponsoredBannerCard({ banner }: { banner?: SpinSponsoredBanner }) {
  if (!banner) return null;
  return <View testID={`spin-sponsored-${banner.placement.toLowerCase()}`} style={styles.card}>
    <View style={styles.heading}><Text style={styles.label}>Sponsored · QA only</Text><NativeText style={styles.advertiser}>{banner.advertiser}</NativeText></View>
    <NativeText style={styles.title}>{banner.headline}</NativeText>
    <NativeText style={styles.body}>{banner.description}</NativeText>
  </View>;
}
const styles = StyleSheet.create({
  card: { width: "100%", borderRadius: radius.card, borderWidth: 1, borderColor: colors.blueBorder, backgroundColor: colors.blueSurface, paddingVertical: 10, paddingHorizontal: 14, gap: 4 },
  heading: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 4 },
  label: { color: colors.secondaryPressed, fontSize: 11, fontWeight: "700" },
  advertiser: { color: colors.textSecondary, fontSize: 11 },
  title: { color: colors.textPrimary, fontSize: 15, fontWeight: "700" },
  body: { color: colors.textPrimary, fontSize: 12, lineHeight: 17 },
});
