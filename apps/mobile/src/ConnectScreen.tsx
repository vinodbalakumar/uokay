import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CallMode, RandomConnectPricing, UserProfile } from "@uokay/contracts";
import React, { memo, useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, FlatList, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { ProfileAvatar } from "./ProfileAvatar";
import { LocalizedText as Text, LocalizedPressable } from "./localization";
import { UOkayLogo } from "./UOkayLogo";
import { UCoinHeaderBadge, UCoinIcon } from "./UCoinHeaderBadge";
import { getConnectCenteredHeaderLayout, getUCoinHeaderMetrics } from "./ucoin-header-layout";
import { callerCallModeDisabledHint } from "./caller-call-mode";
import { CardPresenceLabel } from "./CardPresenceLabel";
import { canStartProfileCall, connectColumnCount, profileMetadataLineCount, profileMetadataSlotHeight, cardLocationPresentation, connectProfilePhotoSize, connectProfileStatus, prioritizeAvailableProfiles } from "./connect-profile-state";
import { categoryTopicNames, DISCOVERY_FILTER_LIMIT, toggleDiscoveryCategory, toggleFilterValue, validDiscoveryFilterValue, validDiscoverySelection, type RecommendedFilters } from "./discovery-filters";
import { getInterestCatalogue, getLanguageCatalogue, getRandomConnectPricing, type InterestCatalogueCategory, type LanguageCatalogueEntry } from "./services/api";
import { colors, radius, shadows, sizes } from "./theme";

export type ConnectScreenProps = {
  session: AuthSession;
  appliedFilters: RecommendedFilters;
  onApplyFilters: (filters: RecommendedFilters) => void;
  onOpenOwnProfile: () => void;
  profiles: UserProfile[];
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  error: string;
  notice: string;
  noticeError: boolean;
  balance: number | null;
  balanceLoading: boolean;
  balanceError: string;
  compactCoinHeader: boolean;
  onRetryBalance: () => void;
  matchingMode: CallMode | null;
  callBusy: boolean;
  enabledMatchModes: CallMode[];
  favouriteIds?: ReadonlySet<string>;
  onRefresh: () => void;
  onLoadMore: () => void;
  onOpenWallet: () => void;
  onOpenProfile: (profile: UserProfile) => void;
  onCall: (profile: UserProfile, mode: CallMode) => void;
  onMatch: (mode: CallMode) => void;
  onCancelMatch: () => void;
  onOpenWaitingRoom: () => void;
  registerInlineBack?: (handler: () => boolean) => () => void;
  onToggleFavourite?: (profile: UserProfile) => void;
};

const online = (profile: UserProfile) => profile.presence === "AVAILABLE" && profile.online;
const ProfileCard = memo(function ProfileCard({
  profile,
  callerModes,
  favourite,
  disabled,
  onOpen,
  onCall,
  onFavourite,
}: {
  profile: UserProfile;
  callerModes: readonly CallMode[];
  favourite: boolean;
  disabled: boolean;
  onOpen: () => void;
  onCall: (mode: CallMode) => void;
  onFavourite?: () => void;
}) {
  const { width: screenWidth, height: screenHeight, fontScale } = useWindowDimensions();
  const metadataLines = profileMetadataLineCount(fontScale);
  const locationHeight = profileMetadataSlotHeight(16, metadataLines, fontScale);
  const languageHeight = profileMetadataSlotHeight(16, metadataLines, fontScale);
  const roomyInterests = fontScale >= 1.3;
  const interestsHeight = profileMetadataSlotHeight(14, roomyInterests ? 2 : 1, fontScale, roomyInterests ? 16 : 8);
  const portrait = connectProfilePhotoSize(screenWidth, screenHeight);
  const location = cardLocationPresentation(profile.showLocation, profile.locationName);
  const isOnline = online(profile);
  const statusText = connectProfileStatus(profile);
  const callEnabled = isOnline && profile.presence === "AVAILABLE";
  const callButton = (mode: CallMode) => {
    const ownModeEnabled = callerModes.includes(mode);
    const enabled = ownModeEnabled && callEnabled && canStartProfileCall(profile, mode);
    return <Pressable
      key={mode}
      testID={`connect-${mode.toLowerCase()}-call`}
      accessibilityRole="button"
      accessibilityLabel={`${mode === "AUDIO" ? "Audio" : "Video"} call ${enabled ? "available" : "unavailable"} for ${profile.nickname}`}
      accessibilityHint={ownModeEnabled ? undefined : callerCallModeDisabledHint(mode)}
      accessibilityState={{ disabled: !enabled || disabled }}
      disabled={!enabled || disabled}
      onPress={() => onCall(mode)}
      style={({ pressed }) => [styles.callButton, pressed && styles.pressed]}
    >
      <View pointerEvents="none" style={[styles.callPill, mode === "AUDIO" ? styles.audioButton : styles.videoButton, (!enabled || disabled) && styles.callDisabled]}>
        <Ionicons name={mode === "AUDIO" ? "call-outline" : "videocam-outline"} size={15} color={enabled && !disabled ? mode === "AUDIO" ? colors.primaryButton : colors.secondaryPressed : colors.textMuted} />
      <Text style={[styles.callLabel, enabled && !disabled && (mode === "AUDIO" ? styles.audioCallLabel : styles.videoCallLabel)]}>{mode === "AUDIO" ? "Audio" : "Video"}</Text>
      </View>
    </Pressable>;
  };

  return <View style={styles.card}>
    <View style={[styles.photoFrame, { width: portrait.width, height: portrait.height }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`View ${profile.nickname}'s profile`} onPress={onOpen} style={StyleSheet.absoluteFill}>
        <ProfileAvatar imageUri={profile.avatarUrl} fallbackImageUri={profile.defaultAvatar?.assetKey} displayName={profile.nickname} gender={profile.gender} variant="portrait" width={portrait.width} height={portrait.height} borderRadius={0} />
      </Pressable>
    </View>
    <View style={styles.cardBody}>
      <View style={styles.nameLine}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open ${profile.nickname}'s profile`} onPress={onOpen} style={styles.namePress}>
          <Text translateContent={false} numberOfLines={1} style={styles.name}>{profile.nickname}</Text>
        </Pressable>
        <View style={styles.presenceSlot}><CardPresenceLabel presence={profile.presence === "AVAILABLE" && !profile.online ? "OFFLINE" : profile.presence} label={statusText} /></View>
        <Pressable accessibilityRole="button" accessibilityLabel={onFavourite ? `${favourite ? "Remove" : "Add"} ${profile.nickname} ${favourite ? "from" : "to"} favourites` : "Favourites unavailable"} accessibilityState={{ disabled: !onFavourite }} disabled={!onFavourite} onPress={onFavourite} style={styles.favouriteButton}>
          <Ionicons name={favourite ? "heart" : "heart-outline"} size={20} color={colors.primary} />
        </Pressable>
      </View>
      <View style={[styles.metadataSlot, styles.locationSlot, { minHeight: locationHeight }]}>{location ? <View accessible accessibilityLabel={location.accessibilityLabel} style={styles.metaLine}><Ionicons name="location" size={15} color={colors.primaryButton} /><Text numberOfLines={metadataLines} adjustsFontSizeToFit minimumFontScale={0.85} style={[styles.meta,styles.locationMeta]}>{location.approximate?<Text>Approx. </Text>:null}<Text translateContent={false}>{location.text}</Text></Text></View> : <Text numberOfLines={metadataLines} style={styles.meta}>Location not available</Text>}</View>
      <View style={[styles.metadataSlot, styles.languageSlot, { minHeight: languageHeight }]}>{profile.languages.length ? <View style={styles.metaLine}><Ionicons name="globe-outline" size={15} color={colors.secondary} /><Text translateContent={false} numberOfLines={metadataLines} style={[styles.meta,styles.languageMeta]}>{profile.languages.join(" · ")}</Text></View> : null}</View>
      <View style={[styles.metadataSlot, { minHeight: interestsHeight }]}>{profile.interests.length ? <View style={[styles.interests,!roomyInterests&&styles.compactInterests]}>{profile.interests.slice(0, 2).map(interest => <View key={interest} style={[styles.interestChip,roomyInterests&&styles.roomyInterestChip]}><Text translateContent={false} accessibilityLabel={interest} numberOfLines={1} style={styles.interestText}>{interest}</Text></View>)}</View> : null}</View>
      <View style={styles.callRow}>{callButton("AUDIO")}{callButton("VIDEO")}</View>
    </View>
  </View>;
});

export function ConnectScreen(props: ConnectScreenProps) {
  const { width, height, fontScale } = useWindowDimensions();
  const [pricing,setPricing]=useState<RandomConnectPricing|null>(null);
  const [pricingError,setPricingError]=useState(false);
  const [pricingRetry,setPricingRetry]=useState(0);
  const [filtersOpen,setFiltersOpen]=useState(false);
  const [draft,setDraft]=useState<RecommendedFilters>({});
  const [focusedCategory,setFocusedCategory]=useState<string|null>(null);
  const [languages,setLanguages]=useState<LanguageCatalogueEntry[]>([]);
  const [categories,setCategories]=useState<InterestCatalogueCategory[]>([]);
  const [catalogueLoading,setCatalogueLoading]=useState(false);
  const [catalogueError,setCatalogueError]=useState(false);
  const [catalogueRetry,setCatalogueRetry]=useState(0);
  useEffect(() => {
    if (!filtersOpen || !props.registerInlineBack) return;
    return props.registerInlineBack(() => { setFiltersOpen(false); return true; });
  }, [filtersOpen, props.registerInlineBack]);
  useEffect(()=>{
    let active=true;
    setPricing(null);setPricingError(false);
    void getRandomConnectPricing(props.session).then(value=>{
      if(active && value.scope==="RANDOM_CONNECT" && value.unit==="DEMO_UCOINS_PER_MINUTE" &&
        Number.isSafeInteger(value.ratesPerMinute.AUDIO) && value.ratesPerMinute.AUDIO>0 &&
        Number.isSafeInteger(value.ratesPerMinute.VIDEO) && value.ratesPerMinute.VIDEO>0) setPricing(value);
      else if(active) setPricingError(true);
    }).catch(()=>{if(active)setPricingError(true);});
    return ()=>{active=false;};
  },[props.session.user.id,pricingRetry]);
  useEffect(()=>{
    if(!filtersOpen)return;
    let active=true;
    setCatalogueLoading(true);setCatalogueError(false);
    void Promise.all([getLanguageCatalogue(props.session),getInterestCatalogue(props.session)]).then(([languageList,categoryList])=>{
      if(active){setLanguages(languageList);setCategories(categoryList);}
    }).catch(()=>{if(active){setLanguages([]);setCategories([]);setCatalogueError(true);}})
      .finally(()=>{if(active)setCatalogueLoading(false);});
    return ()=>{active=false;};
  },[filtersOpen,catalogueRetry,props.session.user.id]);
  const activeFilters=Boolean(props.appliedFilters.languages?.length || props.appliedFilters.topics?.length);
  const selectedCategoryCount=categories.filter(category=>{
    const topics=categoryTopicNames(category);
    return topics.some(topic=>(props.appliedFilters.topics??[]).includes(topic));
  }).length;
  const appliedCount=(props.appliedFilters.languages?.length??0)+(selectedCategoryCount||(props.appliedFilters.topics?.length??0));
  const visibleInterests=(focusedCategory ? categories.filter(item=>item.id===focusedCategory) : categories).flatMap(category=>category.interests).filter(item=>item.active!==false&&validDiscoveryFilterValue(item.displayName));
  const validDraft=validDiscoverySelection(draft);
  const filterBusy=props.callBusy||props.matchingMode!==null;
  const toggleCustomize=()=>{
    if(!filtersOpen){setDraft(props.appliedFilters);setFocusedCategory(null);}
    setFiltersOpen(open=>!open);
  };
  const clearFilters=()=>{if(!filterBusy){setDraft({});props.onApplyFilters({});setFiltersOpen(false);}};
  const applyFilters=()=>{if(validDraft&&!filterBusy){props.onApplyFilters(draft);setFiltersOpen(false);}};
  const columns = connectColumnCount(width, height);
  const data = useMemo(() => {
    return prioritizeAvailableProfiles(props.profiles);
  }, [props.profiles]);
  const renderItem = useCallback(({ item }: { item: UserProfile }) => <ProfileCard
    profile={item}
    callerModes={props.enabledMatchModes}
    favourite={props.favouriteIds?.has(item.id) ?? false}
    disabled={props.callBusy || props.matchingMode !== null}
    onOpen={() => props.onOpenProfile(item)}
    onCall={mode => props.onCall(item, mode)}
    onFavourite={props.onToggleFavourite ? () => props.onToggleFavourite?.(item) : undefined}
  />, [props.callBusy, props.enabledMatchModes, props.favouriteIds, props.matchingMode, props.onCall, props.onOpenProfile, props.onToggleFavourite]);

  const coinMetrics = getUCoinHeaderMetrics(props.balance, props.balanceLoading, props.balanceError, props.compactCoinHeader, fontScale, false);
  const centeredHeader = getConnectCenteredHeaderLayout(Math.min(width, 980) - 32, coinMetrics.badgeWidth);
  const accountControls = <View style={[styles.topbarAccount, centeredHeader.stacked && styles.stackedAccount]}>
        <Pressable testID="connect-own-profile" accessibilityRole="button" accessibilityLabel="Open your profile" onPress={props.onOpenOwnProfile} style={styles.ownAvatar}>
          <ProfileAvatar imageUri={props.session.user.avatarUrl} fallbackImageUri={props.session.user.defaultAvatar?.assetKey} displayName={props.session.user.nickname} gender={props.session.user.gender} size={42}/>
        </Pressable>
        <UCoinHeaderBadge testID="connect-open-wallet" balance={props.balance} balanceLoading={props.balanceLoading} balanceError={props.balanceError} compact={props.compactCoinHeader} onOpenWallet={props.onOpenWallet} onRetryBalance={props.onRetryBalance} showAddIcon={false} />
      </View>;
  const headerActions = <View testID="connect-header-actions" style={styles.headerActionRow}>
    <LocalizedPressable testID="connect-customize" accessibilityRole="button" accessibilityLabel="Customize" accessibilityHint={activeFilters ? `${appliedCount} filters selected` : undefined} accessibilityState={{expanded:filtersOpen}} onPress={toggleCustomize} style={styles.customize}>
      <View pointerEvents="none" style={[styles.customizePill,(filtersOpen||activeFilters)&&styles.customizePillActive]}><Ionicons name="options-outline" size={18} color={colors.primaryButton}/>{activeFilters?<View style={styles.filterActive}/>:null}</View>
    </LocalizedPressable>
    <Pressable testID="connect-join-calls" accessibilityRole="button" accessibilityLabel="Join a call waiting room" accessibilityState={{disabled:props.callBusy||props.matchingMode!==null}} disabled={props.callBusy||props.matchingMode!==null} onPress={props.onOpenWaitingRoom} style={styles.joinPlus}><View pointerEvents="none" style={styles.joinPlusPill}><Ionicons name="add" color={colors.primaryButton} size={18}/></View></Pressable>
  </View>;
  const header = <View style={styles.header}>
    <View testID="connect-centered-header" style={[styles.topbar, { gap: centeredHeader.gap }]}>
      <View style={[styles.topbarSide, { width: centeredHeader.reservedSideWidth }]}>{centeredHeader.stacked ? null : accountControls}</View>
      <View testID="connect-centered-logo" pointerEvents="none" style={styles.centeredLogo}><UOkayLogo width={centeredHeader.logoWidth} height={40} /></View>
      <View style={[styles.topbarActions, { width: centeredHeader.reservedSideWidth }]}>
        {centeredHeader.actionsBelow ? null : headerActions}
      </View>
    </View>
    {centeredHeader.stacked ? accountControls : null}
    {centeredHeader.actionsBelow ? <View style={styles.wrappedHeaderActions}>{headerActions}</View> : null}
    <View testID="connect-hero" style={styles.heading}>
      <View style={styles.heroCopy}><Text testID="connect-title" accessibilityRole="header" style={styles.title}>Making Friends Connect Room</Text><Text style={styles.subtitle}>Find someone to talk with</Text></View>
      <Image source={require("../assets/rooms/connect-rooms.jpg")} accessibilityIgnoresInvertColors accessible={false} resizeMode="cover" style={styles.heroImage}/>
    </View>
    {filtersOpen?<View testID="connect-customize-panel" style={styles.filterPanel}>
      <Text style={styles.filterTitle}>Languages</Text>
      {catalogueLoading?<ActivityIndicator color={colors.primaryButton}/>:catalogueError?<Text style={styles.subtitle}>Filter choices are unavailable. Try again.</Text>:<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChoices}>
        {languages.filter(item=>validDiscoveryFilterValue(item.englishName)).map(item=><FilterChip key={item.id} label={item.englishName} id={`connect-language-${item.id}`} selected={(draft.languages??[]).includes(item.englishName)} onPress={()=>setDraft(current=>({...current,languages:toggleFilterValue(current.languages??[],item.englishName)}))}/>)}
      </ScrollView>}
      <Text style={styles.filterTitle}>Interest categories</Text>
      {!catalogueLoading&&!catalogueError?<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChoices}>
        {categories.filter(category=>categoryTopicNames(category).length>0).map(category=>{
          const topics=categoryTopicNames(category);
          return <FilterChip key={category.id} id={`connect-category-${category.id}`} label={category.displayName} selected={topics.every(topic=>(draft.topics??[]).includes(topic))} onPress={()=>{setFocusedCategory(category.id);setDraft(current=>({...current,topics:toggleDiscoveryCategory(current.topics??[],topics)}));}}/>;
        })}
      </ScrollView>:null}
      {!catalogueLoading&&!catalogueError&&visibleInterests.length>0?<><View style={styles.interestHeading}><Text style={styles.filterTitle}>Interests</Text>{focusedCategory?<Pressable accessibilityRole="button" onPress={()=>setFocusedCategory(null)} style={styles.allTopics}><Text style={styles.customizeText}>All categories</Text></Pressable>:null}</View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterChoices}>
        {visibleInterests.map(item=><FilterChip key={item.id} id={`connect-interest-${item.id}`} label={item.displayName} selected={(draft.topics??[]).includes(item.displayName)} onPress={()=>setDraft(current=>({...current,topics:toggleFilterValue(current.topics??[],item.displayName)}))}/>)}
      </ScrollView></>:null}
      {!validDraft?<Text accessibilityRole="alert" style={styles.errorText}>Choose up to {DISCOVERY_FILTER_LIMIT} languages and topics in each group.</Text>:null}
      {!catalogueLoading&&!catalogueError&&!languages.length&&!categories.length?<Text style={styles.subtitle}>No filter choices available right now.</Text>:null}
      <View style={styles.filterActions}>
        <Pressable testID="connect-filters-clear" accessibilityRole="button" disabled={filterBusy} accessibilityState={{disabled:filterBusy}} onPress={clearFilters} style={styles.clearFilters}><Text style={styles.customizeText}>Clear filters</Text></Pressable>
        {catalogueError?<Pressable accessibilityRole="button" onPress={()=>setCatalogueRetry(value=>value+1)} style={styles.applyFilters}><Text style={styles.applyText}>Retry</Text></Pressable>:<Pressable testID="connect-filters-apply" accessibilityRole="button" accessibilityState={{disabled:catalogueLoading||!validDraft||filterBusy}} disabled={catalogueLoading||!validDraft||filterBusy} onPress={applyFilters} style={[styles.applyFilters,(catalogueLoading||!validDraft||filterBusy)&&styles.matchDisabled]}><Text style={styles.applyText}>Apply filters</Text></Pressable>}
      </View>
    </View>:null}
    <View testID="connect-people-heading" style={styles.feedHeading}><View><Text style={styles.feedTitle}>People to meet</Text><Text style={styles.feedSubtitle}>Profiles and availability from UOkay</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Refresh profiles" disabled={props.loading} onPress={props.onRefresh} style={styles.refresh}><Ionicons name="refresh-outline" size={20} color={colors.primary} /></Pressable></View>
    {props.error ? <View accessibilityRole="alert" style={styles.errorBox}><Text style={styles.errorText}>{props.error}</Text><Pressable accessibilityRole="button" onPress={props.onRefresh}><Text style={styles.retryText}>Retry</Text></Pressable></View> : null}
    {props.notice ? <View accessibilityRole={props.noticeError ? "alert" : "text"} style={[styles.noticeBox, props.noticeError && styles.errorBox]}><Text style={[styles.noticeText, props.noticeError && styles.errorText]}>{props.notice}</Text></View> : null}
  </View>;

  const empty = props.loading && data.length === 0
    ? <View style={styles.empty}><ActivityIndicator color={colors.primary} /><Text style={styles.emptyTitle}>Finding people to meet…</Text></View>
    : <View style={styles.empty}><Ionicons name={props.error ? "cloud-offline-outline" : "people-outline"} size={30} color={colors.primary} /><Text style={styles.emptyTitle}>{props.error ? "Connect is unavailable" : activeFilters ? "No matching profiles" : "No profiles available right now"}</Text><Text style={styles.emptyCopy}>{props.error ? "Check your connection and try again." : activeFilters ? "Try different languages or categories." : "People appear here when eligible profiles are available."}</Text><Pressable accessibilityRole="button" onPress={props.onRefresh} style={styles.emptyRetry}><Text style={styles.emptyRetryText}>Refresh</Text></Pressable>{activeFilters?<Pressable accessibilityRole="button" onPress={clearFilters} style={styles.emptyRetry}><Text style={styles.emptyRetryText}>Clear filters</Text></Pressable>:null}</View>;

  return <View style={styles.screen}>
    <FlatList
      style={styles.profileList}
      key={`connect-${columns}`}
      data={data}
      numColumns={columns}
      keyExtractor={profile => profile.id}
      renderItem={renderItem}
      ListHeaderComponent={header}
      ListEmptyComponent={empty}
      ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
      columnWrapperStyle={columns === 2 ? styles.column : undefined}
      contentContainerStyle={styles.listContent}
      refreshing={props.loading && data.length > 0}
      onRefresh={props.onRefresh}
      onEndReached={props.onLoadMore}
      onEndReachedThreshold={0.5}
      ListFooterComponent={props.loadingMore ? <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} /> : props.hasMore && data.length ? <Text style={styles.moreHint}>More people appear as you scroll</Text> : undefined}
      initialNumToRender={4}
      maxToRenderPerBatch={6}
      windowSize={7}
      removeClippedSubviews
      showsVerticalScrollIndicator={false}
    />
    <View style={styles.matchDock}>
      {props.matchingMode ? <View accessibilityLiveRegion="polite" style={styles.matchingRow}><ActivityIndicator size="small" color={colors.white} /><Text style={styles.matchingText}>Finding an available {props.matchingMode.toLowerCase()} match…</Text><Pressable accessibilityRole="button" accessibilityLabel="Cancel matching" onPress={props.onCancelMatch} style={styles.cancelMatch}><Text style={styles.cancelText}>Cancel</Text></Pressable></View> : <>
        <View style={styles.matchActions}>
          {(["AUDIO","VIDEO"] as const).map(mode=>{
            const enabled=props.enabledMatchModes.includes(mode)&&!props.callBusy && Boolean(pricing && !pricing.billingEnabled);
            const rate=pricing?.ratesPerMinute[mode];
            const modeAvailable=props.enabledMatchModes.includes(mode);
            const rateLabel=!modeAvailable?"Off in call settings":rate!==undefined?`${rate} UCoins per minute`:pricingError?"Rate unavailable":"Checking rate";
            return <Pressable key={mode} testID={`connect-random-${mode.toLowerCase()}`} accessibilityRole="button" accessibilityLabel={`Random ${mode==="AUDIO"?"Audio":"Video"}, ${rateLabel}`} accessibilityState={{disabled:!enabled}} disabled={!enabled} onPress={()=>props.onMatch(mode)} style={styles.matchButton}>
              <View pointerEvents="none" style={[styles.matchPill,mode==="AUDIO"?styles.matchAudio:styles.matchVideo,!enabled&&styles.matchDisabled]}>
              <Ionicons name={mode==="AUDIO"?"call-outline":"videocam-outline"} size={17} color={enabled?mode==="AUDIO"?colors.primaryButton:colors.secondary:colors.textMuted}/>
              <View style={styles.matchCopy}><Text style={[styles.matchLabel,enabled?mode==="AUDIO"?styles.matchAudioLabel:styles.matchVideoLabel:styles.matchDisabledLabel]}>Random {mode==="AUDIO"?"Audio":"Video"}</Text>{modeAvailable&&rate!==undefined?<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.matchRateRow}><UCoinIcon size={12}/><Text style={styles.matchRate}>{rate}/min</Text></View>:<Text style={styles.matchRate}>{rateLabel}</Text>}</View>
              </View>
            </Pressable>;
          })}
        </View>
        {pricingError?<Pressable accessibilityRole="button" onPress={()=>setPricingRetry(value=>value+1)} style={styles.retryPricing}><Text style={styles.matchNotice}>Rates unavailable. Retry</Text></Pressable>:pricing?.billingEnabled?<Text style={styles.matchNotice}>Paid matching unavailable</Text>:!pricing?<Text style={styles.matchNotice}>Checking call rates</Text>:null}
      </>}
    </View>
  </View>;
}

function FilterChip({id,label,selected,onPress}:{id:string;label:string;selected:boolean;onPress:()=>void}) {
  return <Pressable testID={id} accessibilityRole="checkbox" accessibilityState={{checked:selected}} onPress={onPress} style={[styles.filterChip,selected&&styles.filterChipSelected]}><Text style={[styles.filterChipText,selected&&styles.filterChipTextSelected]}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  profileList:{flex:1,minHeight:0},
  listContent: { flexGrow: 1, width: "100%", maxWidth: 980, alignSelf: "center", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 12, gap: 14 },
  header: { gap: 11, paddingBottom: 1 },
  topbar: { width: "100%", minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center" },
  topbarSide: { flexShrink: 0 },
  centeredLogo: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  topbarActions: { flexShrink: 0, flexDirection:"row", alignItems:"center", justifyContent:"flex-end" },
  headerActionRow: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 },
  wrappedHeaderActions: { alignItems: "flex-end" },
  joinPlus:{width:sizes.touchTarget,height:sizes.touchTarget,justifyContent:"center",alignItems:"center"},
  joinPlusPill:{width:30,height:30,justifyContent:"center",alignItems:"center",borderRadius:15,backgroundColor:colors.pinkSurface,borderWidth:1,borderColor:colors.pinkBorder},
  topbarAccount: { flexDirection:"row",alignItems:"center",gap:8,flexShrink:0 },
  stackedAccount: { width: "100%", flexWrap: "wrap" },
  ownAvatar: { minWidth:46,minHeight:46,alignItems:"center",justifyContent:"center" },
  heading: { flexDirection:"row", alignItems:"center",gap:8,padding:9,borderRadius:18,backgroundColor:colors.blueSurface },
  heroCopy: { flex:1,minWidth:0,alignItems:"center",gap:2 },
  heroImage: { width:68,height:68,borderRadius:15,flexShrink:0 },
  customize: { width: sizes.touchTarget, minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center" },
  customizePill: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  customizePillActive: { borderColor: colors.pinkBorder, backgroundColor: colors.pinkSurface },
  customizeText: { flex:1,color:colors.primaryButton,fontWeight:"800",fontSize:13 },
  filterActive: { position: "absolute", top: 0, right: 0, width: 8, height: 8, borderRadius: 4, backgroundColor: colors.primaryButton, borderWidth: 1, borderColor: colors.white },
  filterPanel: { gap:8,padding:12,borderRadius:14,backgroundColor:colors.white,borderWidth:1,borderColor:colors.border },
  interestHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},
  allTopics:{minHeight:sizes.touchTarget,justifyContent:"center",flexDirection:"row",alignItems:"center",paddingHorizontal:8},
  filterTitle: { color:colors.textPrimary,fontSize:13,fontWeight:"800" },
  filterChoices: { gap:8,paddingVertical:2 },
  filterChip: { minHeight:sizes.touchTarget,justifyContent:"center",alignItems:"center",paddingHorizontal:12,borderRadius:14,borderWidth:1,borderColor:colors.border,backgroundColor:colors.white },
  filterChipSelected: { backgroundColor:colors.primaryButton,borderColor:colors.primaryButton },
  filterChipText: { color:colors.textPrimary,fontSize:12 },
  filterChipTextSelected: { color:colors.white,fontWeight:"800" },
  filterActions: { flexDirection:"row",alignItems:"center",gap:8 },
  clearFilters: { flex:1,minHeight:sizes.touchTarget,flexDirection:"row",alignItems:"center",justifyContent:"center",padding:8 },
  applyFilters: { flex:1,minHeight:sizes.touchTarget,justifyContent:"center",alignItems:"center",borderRadius:12,backgroundColor:colors.primaryButton },
  applyText: { color:colors.white,fontSize:13,fontWeight:"800" },
  title: { color: colors.textPrimary, fontSize: 18, lineHeight: 22, fontWeight: "800", textAlign:"center",maxWidth:230 },
  subtitle: { color: colors.textSecondary, fontSize: 13 },
  feedHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  feedTitle: { color: colors.textPrimary, fontSize: 18, fontWeight: "800" },
  feedSubtitle: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  refresh: { width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.white },
  card: { flex: 1, minWidth: 0, overflow: "hidden", flexDirection: "row", alignItems: "stretch", borderRadius: radius.card, borderWidth: 1, borderColor: colors.pinkBorderSoft, backgroundColor: colors.connectProfileCardSurface, ...shadows.card },
  photoFrame: { flexShrink: 0, overflow: "hidden", alignSelf:"center", marginLeft:5, borderRadius:12, backgroundColor: colors.pinkSurface },
  favouriteButton: { flexShrink: 0, width: sizes.touchTarget, height: sizes.touchTarget, alignItems: "center", justifyContent: "center", borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.pinkSurface },
  cardBody: { flex: 1, minWidth: 0, justifyContent: "flex-start", gap: 5, paddingHorizontal: 8, paddingVertical: 6 },
  nameLine: { minHeight: sizes.touchTarget, flexDirection: "row", alignItems: "center", gap: 6 },
  namePress: { flex: 1, minWidth: 24, minHeight:sizes.touchTarget, justifyContent: "center" },
  name: { flexShrink: 1, color: colors.textPrimary, fontSize: 16, fontWeight: "800" },
  presenceSlot: { maxWidth: "42%", minWidth: 0, flexShrink: 1, justifyContent: "center" },
  metaLine: { minWidth: 0, flexDirection: "row", alignItems: "center", gap: 5 },
  metadataSlot: { minWidth: 0, justifyContent: "center", paddingHorizontal: 6, borderRadius: 9 },
  locationSlot: { backgroundColor: colors.pinkSurfaceSoft, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.pinkBorderSoft },
  languageSlot: { backgroundColor: colors.blueSurface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.blueBorder },
  meta: { flex: 1, minWidth: 0, color: colors.textSecondary, fontSize: 12, lineHeight: 16, includeFontPadding: false },
  locationMeta:{color:colors.primaryPressed,fontWeight:"600"},
  languageMeta:{color:colors.secondaryPressed,fontWeight:"700"},
  interests: { minWidth: 0, flexDirection: "row", flexWrap: "wrap", columnGap: 4, rowGap: 4 },
  compactInterests:{flexWrap:"nowrap"},
  interestChip: { maxWidth: "49%", minWidth: 0, flexShrink: 1, paddingHorizontal: 6, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: colors.pinkSurface },
  roomyInterestChip:{maxWidth:"100%"},
  interestText: { color: colors.textPrimary, fontSize: 10, lineHeight: 14, includeFontPadding: false, fontWeight: "700" },
  callRow: { marginTop: "auto", flexDirection: "row", gap: 5, paddingTop: 0 },
  callButton: { flex: 1, minWidth: 0, minHeight: sizes.touchTarget, justifyContent: "center", alignItems: "stretch" },
  callPill: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 5, paddingVertical: 3, borderRadius: 16, borderWidth: 1 },
  audioButton: { backgroundColor: colors.pinkSurface, borderColor: colors.pinkBorder },
  videoButton: { backgroundColor: colors.blueSurface, borderColor: colors.blueBorder },
  callDisabled: { backgroundColor: colors.offlineSurface, borderColor: colors.border },
  callLabel: { color: colors.textMuted, fontSize: 11, fontWeight: "700" },
  audioCallLabel: { color: colors.primaryButton },
  videoCallLabel: { color: colors.secondaryPressed },
  pressed: { opacity: 0.8 },
  column: { gap: 8 },
  matchDock: { flexShrink:0,width:"100%",maxWidth:980,alignSelf:"center",gap:3,paddingHorizontal:16,paddingTop:4,paddingBottom:4,backgroundColor:colors.background,borderTopWidth:StyleSheet.hairlineWidth,borderTopColor:colors.border },
  matchActions: { flexDirection:"row",gap:9 },
  matchButton: { flex:1,minWidth:0,minHeight:sizes.touchTarget,justifyContent:"center",alignItems:"stretch" },
  matchPill: { minHeight:40,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,paddingHorizontal:7,paddingVertical:3,borderRadius:20,borderWidth:1,backgroundColor:colors.white },
  matchAudio: { borderColor:colors.pinkBorder,backgroundColor:colors.pinkSurface },
  matchVideo: { borderColor:colors.blueBorder,backgroundColor:colors.blueSurface },
  matchCopy: { flexShrink:1,minWidth:0,gap:0 },
  matchLabel: { color:colors.textPrimary,fontSize:13,lineHeight:17,fontWeight:"800" },
  matchAudioLabel: { color:colors.primaryButton },
  matchVideoLabel: { color:colors.secondaryPressed },
  matchDisabledLabel: { color:colors.textMuted },
  matchRateRow: { flexDirection:"row",alignItems:"center",gap:3 },
  matchRate: { color:colors.textSecondary,fontSize:11,lineHeight:14,fontWeight:"700" },
  matchNotice: { color:colors.textMuted,fontSize:10,textAlign:"center" },
  retryPricing: { minHeight:sizes.touchTarget,justifyContent:"center",alignItems:"center" },
  matchDisabled: { backgroundColor:colors.offlineSurface,borderColor:colors.border },
  matchingRow: { minHeight:60,flexDirection:"row",alignItems:"center",gap:10,padding:8,borderRadius:14,backgroundColor:colors.primaryButton },
  matchingText: { flex: 1, color: colors.white, fontSize: 13, fontWeight: "800" },
  cancelMatch: { minHeight: sizes.touchTarget, alignItems: "center", justifyContent: "center", paddingHorizontal: 13, borderRadius: 13, backgroundColor: colors.white },
  cancelText: { color: colors.primaryButton, fontSize: 12, fontWeight: "900" },
  moreHint: { color: colors.textMuted, fontSize: 11, textAlign: "center", marginVertical: 16 },
  errorBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.errorSurface },
  noticeBox: { padding: 10, borderRadius: 12, backgroundColor: colors.pinkSurface },
  noticeText: { color: colors.textPrimary, fontSize: 12 },
  errorText: { flex: 1, color: colors.error, fontSize: 12 },
  retryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
  empty: { minHeight: 180, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 },
  emptyTitle: { color: colors.textPrimary, fontSize: 16, fontWeight: "800", textAlign: "center" },
  emptyCopy: { color: colors.textSecondary, fontSize: 12, textAlign: "center" },
  emptyRetry: { minHeight: sizes.touchTarget, justifyContent: "center", paddingHorizontal: 17, marginTop: 3, borderRadius: 13, backgroundColor: colors.pinkSurface },
  emptyRetryText: { color: colors.primaryButton, fontSize: 12, fontWeight: "800" },
});
