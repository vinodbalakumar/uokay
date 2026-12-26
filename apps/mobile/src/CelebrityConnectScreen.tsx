import { callerAllowsCallMode, callerCallModeDisabledHint } from "./caller-call-mode";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, CreatorDiscoveryProfile } from "@uokay/contracts";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, FlatList, Image, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { ApiRequestError, followCreator, getCreatorDiscovery, getCreatorPhotoReadiness, unfollowCreator } from "./services/api";
import { resolveAvatarImageSource } from "./avatar-image";
import { ProfileAvatar } from "./ProfileAvatar";
import { colors, radius, shadows, sizes, typography } from "./theme";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { presenceColor, presenceLabel } from "./presence";
import { publicLocationPresentation } from "./connect-profile-state";
import { creatorCallModes, creatorCountry, directoryResponseCurrent, filterCreatorCountry, filterCreatorDirectory, type CreatorDiscoveryFilter } from "./creator-discovery-view";

import { countryEnglishName } from "./country-search";

export type CelebrityConnectProps = {
  session: AuthSession;
  onBack: () => void;
  registerInlineBack?: (handler:()=>boolean)=>()=>void;
  onJoinRoom?: (roomId: string, mediaMode: CallMode) => void;
  onCall?: (creator: CreatorDiscoveryProfile, mode: CallMode) => void;
};

const filters: readonly { value: CreatorDiscoveryFilter; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: "ALL", label: "All", icon: "people-outline" },
  { value: "LIVE", label: "Live Now", icon: "radio-outline" },
  { value: "AVAILABLE", label: "Available", icon: "checkmark-circle-outline" },
  { value: "FOLLOWING", label: "Following", icon: "heart-outline" },
];

// The directory only authorizes a profile image. Never substitute a private gallery asset.
function CreatorCover({ avatarUrl }: { avatarUrl: string | null }) {
  const source = resolveAvatarImageSource(avatarUrl);
  const [failedUri, setFailedUri] = useState<string>();
  if (!source || failedUri === source.uri) return <Ionicons name="person-outline" color={colors.secondaryPressed} size={52} />;
  return <Image source={source} onError={() => setFailedUri(source.uri)} accessible={false}
    resizeMode="cover" style={StyleSheet.absoluteFill} />;
}

/** Displays only API-approved/explicitly assigned creator profiles and server-reported room presence. */
export function CelebrityConnectScreen({ session, onBack, onJoinRoom, onCall, registerInlineBack }: CelebrityConnectProps) {
  const { width } = useWindowDimensions();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const columns = (measuredWidth || width) >= 760 ? 2 : 1;
  const [creators, setCreators] = useState<CreatorDiscoveryProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyCreatorIds, setBusyCreatorIds] = useState<ReadonlySet<string>>(new Set());
  const followLocks = useRef(new Set<string>());
  const [filter, setFilter] = useState<CreatorDiscoveryFilter>("ALL");
  const [query, setQuery] = useState("");
  const [country,setCountry]=useState("all");
  const [detailId,setDetailId]=useState<string|null>(null);
  const [foreground,setForeground]=useState(AppState.currentState==="active");
  const [fresh,setFresh]=useState(false);
  const scope=useRef(0), request=useRef(0), inFlight=useRef(false), sessionRef=useRef(session), readAbort=useRef<AbortController|null>(null);
  sessionRef.current=session;
  useEffect(()=>{const sub=AppState.addEventListener("change",state=>{setForeground(state==="active");if(state!=="active")setFresh(false);});return()=>sub.remove();},[]);
  useEffect(()=>registerInlineBack?.(()=>{if(!detailId)return false;setDetailId(null);return true;}),[registerInlineBack,detailId]);
  const [error, setError] = useState("");
  const [followError, setFollowError] = useState("");

  const refresh = useCallback(async (pull = false) => {
    if(!foreground||inFlight.current||followLocks.current.size)return;
    const owner=scope.current,id=++request.current,target=sessionRef.current;
    inFlight.current=true; const controller=new AbortController();readAbort.current=controller;const timeout=setTimeout(()=>controller.abort(),8000);
    if (pull) setRefreshing(true);
    try {
      const result=await getCreatorDiscovery(target,20,controller.signal);
      if(!directoryResponseCurrent({scope:owner,sequence:id,token:target.accessToken},{scope:scope.current,sequence:request.current,token:sessionRef.current.accessToken}))return;
      setCreators(result);setFresh(true);setError("");
    } catch (cause) {
      if(owner===scope.current&&id===request.current){setFresh(false);setError(cause instanceof ApiRequestError ? cause.message : "Creator discovery is unavailable right now.");}
    } finally {
      clearTimeout(timeout);
      if(readAbort.current===controller)readAbort.current=null;
      if(owner===scope.current&&id===request.current){inFlight.current=false;setLoading(false);setRefreshing(false);}
    }
  }, [foreground]);
  useEffect(()=>{
    scope.current++;request.current++;inFlight.current=false;followLocks.current.clear();setCreators([]);setBusyCreatorIds(new Set());setDetailId(null);setCountry("all");setFresh(false);setLoading(true);setError("");setFollowError("");
    return()=>{scope.current++;request.current++;readAbort.current?.abort();inFlight.current=false;followLocks.current.clear();};
  },[session.user.id,session.accessToken]);
  useEffect(()=>{if(!foreground)return;void refresh();const timer=setInterval(()=>void refresh(),15000);return()=>{clearInterval(timer);request.current++;readAbort.current?.abort();inFlight.current=false;};},[foreground,refresh,session.user.id,session.accessToken]);
  const toggleFollow = async (creator: CreatorDiscoveryProfile) => {
    if (followLocks.current.has(creator.id)||!fresh||!foreground) return;
    const owner=scope.current,target=sessionRef.current;
    request.current++;readAbort.current?.abort();inFlight.current=false;setRefreshing(false);
    followLocks.current.add(creator.id);
    setBusyCreatorIds(new Set(followLocks.current));setFollowError("");
    try {
      const result = creator.isFollowing
        ? await unfollowCreator(session, creator.id)
        : await followCreator(session, creator.id);
      if(owner===scope.current&&sessionRef.current.accessToken===target.accessToken)setCreators(current => current.map(item => item.id === result.creatorId ? { ...item, isFollowing: result.isFollowing } : item));
    } catch (cause) {
      if(owner===scope.current)setFollowError(cause instanceof ApiRequestError ? cause.message : "Could not update this follow right now.");
    } finally {
      if(owner===scope.current){followLocks.current.delete(creator.id);setBusyCreatorIds(new Set(followLocks.current));void refresh();}
    }
  };
  const countryLabel=(value:string)=>value==="unknown"?"Location not available":value==="all"?"All countries":countryEnglishName(value);
  const countries=useMemo(()=>["all",...Array.from(new Set(creators.map(creatorCountry))).sort((a,b)=>a==="unknown"?1:b==="unknown"?-1:countryEnglishName(a).localeCompare(countryEnglishName(b)))],[creators]);
  const matching = useMemo(() => filterCreatorCountry(filterCreatorDirectory(creators, "ALL", query), country), [creators, query, country]);
  const visibleCreators = useMemo(() => filterCreatorDirectory(matching, filter, ""), [matching, filter]);
  const liveCount = fresh && foreground && !error ? matching.filter(item => item.liveRoom).length : 0;

  const renderCreator = ({ item }: { item: CreatorDiscoveryProfile }) => {
    const inProfile = detailId === item.id;
    const statusText = presenceLabel(item.presence);
    const statusColor = presenceColor(item.presence);
    const modes = creatorCallModes(item);
    const followBusy = busyCreatorIds.has(item.id);
    const followUnavailable = item.followUnavailable && !item.isFollowing;
    const availableLocation = publicLocationPresentation(item.showLocation, item.locationName);
    const discoveryAvailable = fresh && foreground && !error;
    const isQaOnly = item.qaTemporary === true || item.featuredCelebrity === true;

    return <View style={[styles.card, !inProfile && columns === 2 && styles.cardWide]}>
      <Pressable testID={`creator-profile-${item.id}`} disabled={inProfile} accessible={!inProfile}
        accessibilityRole={inProfile ? undefined : "button"}
        accessibilityLabel={inProfile ? undefined : `View ${item.displayName} profile. ${discoveryAvailable ? statusText : "Status unavailable"}`}
        onPress={()=>setDetailId(item.id)}>
        <View style={[styles.cover, inProfile && styles.profileCover]}>
          <CreatorCover avatarUrl={item.avatarUrl} />
          {discoveryAvailable && item.liveRoom ? <View style={styles.coverLive}><Text style={styles.coverLiveText}>LIVE</Text></View> : null}
        </View>
        <View style={styles.creatorTop}>
          <View style={styles.overlap}>
            <ProfileAvatar imageUri={item.avatarUrl} fallbackImageUri={item.defaultAvatar?.assetKey} displayName={item.displayName}
              gender={item.gender} size={76} online={discoveryAvailable && item.presence === "AVAILABLE"} />
          </View>
          <View style={styles.creatorDetails}>
            <Text translateContent={false} numberOfLines={2} style={styles.name}>{item.displayName}{typeof item.age === "number" ? `, ${item.age}` : ""}</Text>
            {!isQaOnly && item.celebrityApproved === true ? <View accessibilityLabel="Administrator-approved celebrity, not identity verification" style={styles.celebrityBadge}><Ionicons name="star" size={12} color={colors.secondaryPressed} /><Text style={styles.celebrityBadgeText}>Celebrity</Text></View> : null}
            <Text style={styles.creatorLabel}>{item.qaTemporary ? "Temporary QA creator access" : isQaOnly ? "QA preview" : "Application approved · not identity verified"}</Text>
            <View style={styles.presenceRow}><View style={[styles.dot, { backgroundColor: discoveryAvailable ? statusColor : colors.offlineStatus }]} /><Text style={styles.presence}>{discoveryAvailable ? statusText : "Status unavailable"}</Text></View>
            {item.languages.length > 0 ? <View style={styles.metaRow}><Ionicons name="globe-outline" size={14} color={colors.secondaryPressed} /><Text translateContent={false} numberOfLines={2} style={styles.meta}>{item.languages.join(" · ")}</Text></View> : null}
            {availableLocation ? <View accessibilityLabel={availableLocation.accessibilityLabel} style={styles.metaRow}><Ionicons name="location-outline" size={14} color={colors.primaryButton} /><Text translateContent={false} style={styles.meta}>{availableLocation.text}</Text></View> : null}
            <Text style={styles.countryText}>{creatorCountry(item)==="unknown"?countryLabel("unknown"):`Approx. ${countryLabel(creatorCountry(item))}`}</Text>
          </View>
          {!inProfile ? <Ionicons name="chevron-forward" size={18} color={colors.secondaryPressed} /> : null}
        </View>
      </Pressable>
      {inProfile ? <View style={styles.about}>
        <Text accessibilityRole="header" style={styles.personalCallTitle}>About</Text>
        <Text translateContent={false} style={styles.bio}>{item.bio?.trim() || "No introduction available"}</Text>
      </View> : null}

      {item.liveRoom && discoveryAvailable ? <View style={styles.roomRow}>
        <View style={styles.roomIcon}><Ionicons name={item.liveRoom.mediaMode === "AUDIO" ? "radio-outline" : "videocam-outline"} size={22} color={colors.primaryButton} /></View>
        <View style={styles.roomCopy}>
          <Text numberOfLines={2} translateContent={false} style={styles.roomTitle}>{item.liveRoom.title}</Text>
          <Text style={styles.roomMeta}>LIVE {item.liveRoom.mediaMode} · {item.liveRoom.viewerCount} watching</Text>
        </View>
      </View> : null}

      <View style={styles.actions}>
        <Pressable testID={`creator-follow-${item.id}`} accessibilityRole="button" accessibilityLabel={followUnavailable ? "Follow unavailable" : item.isFollowing ? `Unfollow ${item.displayName}` : `Follow ${item.displayName}`} accessibilityState={{ disabled: followBusy || !discoveryAvailable || followUnavailable, selected: item.isFollowing }} disabled={followBusy || !discoveryAvailable || followUnavailable} onPress={() => void toggleFollow(item)} style={({ pressed }) => [styles.follow, item.isFollowing && styles.following, (followBusy || followUnavailable) && styles.disabled, pressed && styles.pressed]}>
          {followBusy ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name={item.isFollowing ? "heart" : "heart-outline"} size={19} color={colors.primaryButton} />}
          <Text style={styles.followText}>{followUnavailable ? "Follow unavailable" : item.isFollowing ? "Following" : "Follow"}</Text>
        </Pressable>
        {item.liveRoom && onJoinRoom && discoveryAvailable ? <Pressable testID={`creator-join-${item.id}`} accessibilityRole="button" accessibilityLabel={`Join live ${item.liveRoom.mediaMode.toLowerCase()} broadcast ${item.liveRoom.title}`} onPress={() => onJoinRoom(item.liveRoom!.id, item.liveRoom!.mediaMode)} style={({ pressed }) => [styles.join, pressed && styles.pressed]}><Ionicons name="radio-outline" size={18} color={colors.white} /><Text style={styles.joinText}>Join Live</Text></Pressable> : null}
      </View>

      {discoveryAvailable && modes.length > 0 && onCall ? <View style={styles.personalCall}>
        <Text style={styles.personalCallTitle}>Personal calls</Text>
        <View style={styles.actions}>
          {modes.map(mode => {
            const enabled = callerAllowsCallMode(session.user, mode);
            return <Pressable key={mode} testID={`creator-call-${mode.toLowerCase()}-${item.id}`} accessibilityRole="button" accessibilityLabel={`Request ${mode.toLowerCase()} call with ${item.displayName}. Rate unavailable. They must accept the call`} accessibilityHint={enabled ? undefined : callerCallModeDisabledHint(mode)} accessibilityState={{ disabled: !enabled }} disabled={!callerAllowsCallMode(session.user, mode)} onPress={() => onCall(item, mode)} style={({ pressed }) => [styles.call, mode === "AUDIO" ? styles.audio : styles.video, !enabled && styles.callDisabled, pressed && enabled && styles.pressed]}>
              <Ionicons name={mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={19} color={enabled ? colors.white : colors.textMuted} />
              <View style={styles.callCopy}>
                <Text style={[styles.callText, !enabled && styles.muted]}>{mode === "AUDIO" ? "Audio Call" : "Video Call"}</Text>
                <Text style={[styles.rate, !enabled && styles.muted]}>Rate unavailable</Text>
              </View>
            </Pressable>;
          })}
        </View>
        <Text style={styles.callNote}>The creator must accept your call.</Text>
      </View> : null}
    </View>;
  };

  const header = <>
    <View style={styles.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={styles.iconButton}><Ionicons name="chevron-back" size={23} color={colors.textPrimary} /></Pressable>
      <View style={styles.logo}>
        <UOkayLogo width={72} height={30} />
        <Text accessibilityRole="header" style={styles.headerTitle}>Celebrity Connect</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh creator profiles" accessibilityState={{ disabled: refreshing }} disabled={refreshing} onPress={() => void refresh(true)} style={[styles.iconButton, refreshing && styles.disabled]}>{refreshing ? <ActivityIndicator size="small" color={colors.primaryButton} /> : <Ionicons name="refresh-outline" size={21} color={colors.primaryButton} />}</Pressable>
    </View>
    <ScrollView horizontal testID="celebrity-countries" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.countryFilters}>
      {countries.map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: country === value }}
        onPress={() => setCountry(value)} style={[styles.filter, country === value && styles.countrySelected]}>
        <Ionicons name="globe-outline" size={16} color={country === value ? colors.white : colors.secondaryPressed} />
        <Text style={[styles.filterText, country === value && styles.filterTextSelected]}>{countryLabel(value)}</Text>
      </Pressable>)}
    </ScrollView>
    <View style={styles.searchBox}>
      <Ionicons name="search-outline" size={21} color={colors.textMuted} />
      <TextInput testID="celebrity-search" value={query} onChangeText={setQuery} placeholder="Search creators or language" placeholderTextColor={colors.textMuted} accessibilityLabel="Search creators or language" returnKeyType="search" autoCapitalize="none" autoCorrect={false} maxLength={80} style={styles.searchInput} />
      {query.length > 0 ? <Pressable accessibilityRole="button" accessibilityLabel="Clear creator search" onPress={() => setQuery("")} style={styles.clearSearch}><Ionicons name="close-circle-outline" size={20} color={colors.textMuted} /></Pressable> : null}
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>{filters.map(({ value, label, icon }) => {
      const active = filter === value;
      return <Pressable key={value} testID={`celebrity-filter-${value.toLowerCase()}`} accessibilityRole="radio" accessibilityState={{ checked: active }} onPress={() => setFilter(value)} style={[styles.filter, active && styles.filterSelected]}><Ionicons name={icon} size={16} color={active ? colors.white : colors.textSecondary} /><Text style={[styles.filterText, active && styles.filterTextSelected]}>{label}{value === "LIVE" && !error && liveCount > 0 ? ` (${liveCount})` : ""}</Text></Pressable>;
    })}</ScrollView>
    <View style={styles.sectionHeading}><Text style={styles.title}>{filter === "LIVE" ? "Live now" : filter === "AVAILABLE" ? "Available creators" : filter === "FOLLOWING" ? "Following" : "Discover creators"}</Text>{!loading && !error ? <Text style={styles.resultCount}>{visibleCreators.length}</Text> : null}</View>
    {error ? <View accessibilityRole="alert" style={styles.errorCard}><View style={styles.errorCopy}><Text style={styles.error}>{error}</Text><Text style={styles.errorDetail}>Refresh to check current availability.</Text></View><Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.retryButton}><Text style={styles.retry}>Retry</Text></Pressable></View> : null}
    {followError ? <View accessibilityRole="alert" style={styles.errorCard}><Text style={styles.error}>{followError}</Text><Pressable accessibilityRole="button" accessibilityLabel="Dismiss follow error" onPress={() => setFollowError("")} style={styles.retryButton}><Ionicons name="close" size={20} color={colors.error} /></Pressable></View> : null}
  </>;

  const empty = loading ? <View style={styles.empty}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.emptyTitle}>Loading creators…</Text></View>
    : error ? undefined : <View style={styles.empty}>
      <View style={styles.emptyIcon}><Ionicons name={query.trim() ? "search-outline" : filter === "LIVE" ? "radio-outline" : filter === "FOLLOWING" ? "heart-outline" : "people-outline"} size={26} color={colors.primaryButton} /></View>
      <Text style={styles.emptyTitle}>{query.trim() ? "No matching creators" : filter === "LIVE" ? "No creators are live right now" : filter === "AVAILABLE" ? "No creators are available right now" : filter === "FOLLOWING" ? "You are not following creators yet" : "No approved creators yet"}</Text>
      <Text style={styles.emptyCopy}>{query.trim() ? "Try a different name or language." : filter === "FOLLOWING" ? "Follow creators to find them here." : filter === "ALL" ? "Creator profiles appear here after review." : "Refresh to check for new activity."}</Text>
      <Pressable accessibilityRole="button" onPress={() => { if (query.trim()) setQuery(""); else if (filter === "FOLLOWING") setFilter("ALL"); else void refresh(true); }} style={styles.emptyAction}><Text style={styles.emptyActionText}>{query.trim() ? "Clear search" : filter === "FOLLOWING" ? "Discover creators" : "Refresh"}</Text></Pressable>
    </View>;

  const detail=creators.find(item=>item.id===detailId);
  if (detailId) return <View style={styles.screen}>
    <ScrollView testID="celebrity-profile" style={[styles.directory, styles.profile]} contentContainerStyle={styles.list}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back to creators" onPress={() => setDetailId(null)} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={23} color={colors.textPrimary} />
        </Pressable>
        <Text accessibilityRole="header" style={styles.headerTitle}>Creator profile</Text>
        <View style={{ width: sizes.touchTarget }} />
      </View>
      {error || followError ? <Text accessibilityRole="alert" style={styles.error}>{error || followError}</Text> : null}
      {detail ? <>
        {renderCreator({ item: detail })}
        {fresh && foreground && !error && !detail.featuredCelebrity && detail.celebrityApproved===true&&!detail.qaTemporary?<CelebrityPhotoAvailability
          key={session.user.id + ":" + detail.id} session={session} creatorId={detail.id} /> : null}
      </> : <Text style={styles.error}>Creator is no longer available.</Text>}
    </ScrollView>
  </View>;
  return <View style={styles.screen} onLayout={event => setMeasuredWidth(event.nativeEvent.layout.width)}>
    <FlatList testID="celebrity-directory" data={visibleCreators} key={columns} numColumns={columns} keyExtractor={item => item.id} renderItem={renderCreator} ListHeaderComponent={header} ListEmptyComponent={empty} style={styles.directory} contentContainerStyle={styles.list} columnWrapperStyle={columns === 2 ? styles.columns : undefined} refreshing={refreshing} onRefresh={() => void refresh(true)} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" />
  </View>;
}

/** No placeholder faces, public avatar reuse, price or unlock control while delivery is unavailable. */
function CelebrityPhotoAvailability({session,creatorId}:{session:AuthSession;creatorId:string}){
  const [checking,setChecking]=useState(true);
  useEffect(()=>{let current=true;setChecking(true);void getCreatorPhotoReadiness(session,creatorId).catch(()=>undefined).finally(()=>{if(current)setChecking(false)});return()=>{current=false}},[session.user.id,session.accessToken,creatorId]);
  return <View style={styles.card}><Text accessibilityRole="header" style={styles.title}>Photos</Text><Text accessibilityLiveRegion="polite" style={styles.bio}>{checking?"Checking photo availability…":"Creator photos are unavailable right now."}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", backgroundColor: colors.background },
  directory: { width: "100%", maxWidth: 1040, flex: 1 },
  list: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 26, gap: 12 },
  columns: { gap: 12, alignItems: "flex-start" },
  header: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  iconButton: { width: sizes.touchTarget, height: sizes.touchTarget, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border },
  logo: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  headerTitle: { color: colors.textPrimary, fontSize: 17, fontWeight: "800", textAlign: "center", flexShrink: 1 },
  profile: { maxWidth: 620 },
  about: { gap: 6, padding: 12, backgroundColor: colors.pinkSurfaceSoft, borderRadius: 14 },
  searchBox: { flexDirection: "row", alignItems: "center", gap: 9, borderRadius: 14, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.white, paddingLeft: 14, minHeight: 50, marginBottom: 13 },
  searchInput: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 10, paddingRight: 8, color: colors.textPrimary, fontSize: 15 },
  clearSearch: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
  filters: { gap: 8, paddingBottom: 12 },
  countrySelected: { borderColor: colors.primaryButton, backgroundColor: colors.primaryButton },
  filter: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  filterSelected: { borderColor: colors.textPrimary, backgroundColor: colors.textPrimary },
  filterText: { color: colors.textSecondary, fontSize: 13, fontWeight: "600" },
  filterTextSelected: { color: colors.white },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  title: { ...typography.sectionTitle, flex: 1, color: colors.textPrimary },
  resultCount: { fontSize: 13, fontWeight: "700", color: colors.textSecondary, backgroundColor: colors.offlineSurface, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 4 },
  countryFilters:{gap:8,paddingBottom:10},
  countryText:{fontSize:12,fontWeight:"700",color:colors.secondaryPressed},
  card: { gap: 8, padding: 12, borderRadius: radius.card, backgroundColor: colors.white, borderWidth: 1, borderColor: colors.border, ...shadows.card },
  cardWide: { flex: 1, minWidth: 0 },
  cover: { width: "100%", aspectRatio: 1.7, minHeight: 160, maxHeight: 300, borderRadius: 16, overflow: "hidden",
    backgroundColor: colors.blueSurface, alignItems: "center", justifyContent: "center" },
  profileCover: { aspectRatio: 1.25, maxHeight: 380 },
  coverLive:{position:"absolute",right:10,top:10,borderRadius:8,paddingHorizontal:9,paddingVertical:5,backgroundColor:colors.error},
  coverLiveText:{fontSize:11,fontWeight:"800",color:colors.white},
  overlap: { marginTop: -50, padding: 4, backgroundColor: colors.white, borderRadius: 44 },
  creatorTop: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingTop: 10, paddingHorizontal: 4 },
  creatorDetails: { flex: 1, minWidth: 0, gap: 5 },
  name: { color: colors.textPrimary, fontSize: 18, lineHeight: 23, fontWeight: "700" },
  creatorLabel: { color: colors.textSecondary, fontSize: 11, lineHeight: 16, fontWeight: "500" },
  celebrityBadge: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 4, paddingHorizontal: 7, paddingVertical: 4, backgroundColor: colors.blueSurface, borderRadius: 7 },
  celebrityBadgeText: { color: colors.secondaryPressed, fontWeight: "700", fontSize: 11 },
  presenceRow: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, backgroundColor: colors.offlineSurface },
  dot: { width: 8, height: 8, borderRadius: 4 },
  presence: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  meta: { flex: 1, minWidth: 0, color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  bio: { color: colors.textSecondary, fontSize: 13, lineHeight: 19 },
  roomRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 12, borderRadius: 13, backgroundColor: colors.pinkSurfaceSoft, borderWidth: 1, borderColor: colors.pinkBorderSoft },
  roomIcon: { width: 42, height: 42, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: colors.pinkSurface },
  roomCopy: { flex: 1, minWidth: 0, gap: 4 },
  roomTitle: { color: colors.textPrimary, fontSize: 14, lineHeight: 19, fontWeight: "700" },
  roomMeta: { color: colors.primaryButton, fontSize: 12, lineHeight: 16, fontWeight: "600" },
  actions: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  follow: { flexGrow: 1, flexBasis: 112, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurfaceSoft },
  following: { backgroundColor: colors.pinkSurface },
  followText: { color: colors.primaryButton, fontSize: 14, fontWeight: "700" },
  join: { flexGrow: 1, flexBasis: 112, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primaryButton },
  joinText: { color: colors.white, fontWeight: "700", fontSize: 14 },
  personalCall: { borderTopWidth: 1, borderColor: colors.divider, paddingTop: 10, gap: 7 },
  personalCallTitle: { color: colors.textPrimary, fontSize: 12, fontWeight: "700" },
  call: { flexGrow: 1, flexBasis: 112, minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1 },
  audio: { backgroundColor: colors.primaryButton, borderColor: colors.primaryButton },
  video: { backgroundColor: colors.secondaryPressed, borderColor: colors.secondaryPressed },
  callDisabled: { backgroundColor: colors.offlineSurface, borderColor: colors.inputBorder },
  callCopy: { flexShrink: 1, alignItems: "center", paddingVertical: 7 },
  callText: { fontSize: 14, fontWeight: "700", color: colors.white, textAlign: "center" },
  rate: { fontSize: 11, color: colors.white, textAlign: "center" },
  muted: { color: colors.textMuted },
  callNote: { color: colors.textSecondary, fontSize: 11, lineHeight: 16 },
  disabled: { opacity: 0.65 },
  pressed: { opacity: 0.8 },
  empty: { alignItems: "center", gap: 10, paddingVertical: 25, paddingHorizontal: 14, borderRadius: radius.card, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  emptyIcon: { width: 54, height: 54, alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: colors.pinkSurface },
  emptyTitle: { color: colors.textPrimary, fontSize: 17, lineHeight: 23, fontWeight: "700", textAlign: "center" },
  emptyCopy: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: "center" },
  emptyAction: { alignItems: "center", justifyContent: "center", minHeight: sizes.touchTarget, paddingHorizontal: 22, backgroundColor: colors.pinkSurfaceSoft, borderRadius: 12, borderWidth: 1, borderColor: colors.pinkBorderSoft },
  emptyActionText: { color: colors.primaryButton, fontWeight: "700", fontSize: 13 },
  errorCard: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.errorBorder, backgroundColor: colors.errorSurface },
  errorCopy: { flex: 1, minWidth: 0, gap: 4 },
  error: { flex: 1, color: colors.error, fontSize: 13, lineHeight: 19 },
  errorDetail: { color: colors.textSecondary, fontSize: 12, lineHeight: 17 },
  retryButton: { minHeight: sizes.touchTarget, minWidth: sizes.touchTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: 9 },
  retry: { color: colors.primaryButton, fontWeight: "700", fontSize: 13 },
});
