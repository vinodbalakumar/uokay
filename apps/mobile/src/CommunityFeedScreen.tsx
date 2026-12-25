import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, FlatList, Modal, ScrollView, Share, StyleSheet, View, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, CommunityFeedPage, CommunityMoment, CommunityMomentKind } from "@uokay/contracts";
import { LocalizedPressable as Pressable, LocalizedText as Text, LocalizedTextInput as TextInput } from "./localization";
import { ProfileAvatar } from "./ProfileAvatar";
import { colors, radius, spacing } from "./theme";
import { blockUser, getCommunityFeed, removeCommunityMoment, reportCommunityMoment, setCommunityMomentLike, submitCommunityMoment } from "./services/api";
import { communityErrorIsUnavailable, communityShareMessage, groupCommunityStories, mergeCommunityPosts } from "./community-feed-model";

export async function canShowCommunityFeed(session: AuthSession, signal: AbortSignal) {
  try { await getCommunityFeed(session, undefined, signal); return !signal.aborted; }
  catch { return false; }
}

type Props = {
  session: AuthSession;
  onBlocked: (authorId:string) => void;
  onUnavailable: () => void;
  onFindPeople?: () => void;
};
type StoryViewer = {authorId:string; index:number};
type Compose = {kind:CommunityMomentKind; body:string; consent:boolean};
const initial = (): CommunityFeedPage => ({stories:[],posts:[],submissions:[],nextCursor:null});

export function CommunityFeedScreen(props:Props) {
  const [active,setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const listener = AppState.addEventListener("change", next => setActive(next === "active"));
    return () => listener.remove();
  },[]);
  // Do not retain any potentially stale private feed content when backgrounded.
  return active ? <CommunityTimeline key={props.session.user.id} {...props} /> : null;
}

function CommunityTimeline({session,onBlocked,onUnavailable,onFindPeople}:Props) {
  const [page,setPage]=useState<CommunityFeedPage>(initial);
  const [loading,setLoading]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [paging,setPaging]=useState(false);
  const [error,setError]=useState("");
  const [pending,setPending]=useState<string|null>(null);
  const [compose,setCompose]=useState<Compose|null>(null);
  const [story,setStory]=useState<StoryViewer|null>(null);
  const [now,setNow]=useState(Date.now());
  const {width}=useWindowDimensions();
  const maxWidth=Math.min(width,640);
  const lifecycle=useRef<AbortController|null>(null);
  const inFlight=useRef(false);
  const write=useRef(false);
  const mutation=useRef(0);
  const pagingCursor=useRef<string|null>(null);
  const currentPage=useRef(page);
  currentPage.current=page;
  const unavailable=useRef(onUnavailable);
  unavailable.current=onUnavailable;

  const load=useCallback(async (mode:"initial"|"refresh"|"page"|"poll") => {
    const signal=lifecycle.current?.signal;
    if (!signal || signal.aborted || inFlight.current || write.current) return;
    const cursor=mode==="page" ? currentPage.current.nextCursor : undefined;
    if (mode==="page" && (!cursor || pagingCursor.current===cursor)) return;
    inFlight.current=true;
    const before=mutation.current;
    if (mode==="page") {pagingCursor.current=cursor!;setPaging(true);}
    else if (mode!=="poll") setRefreshing(mode==="refresh");
    setError("");
    try {
      const result=await getCommunityFeed(session,cursor??undefined,signal);
      if (signal.aborted || before!==mutation.current) return;
      if (mode==="page") setPage(prev=>({...prev,posts:mergeCommunityPosts(prev.posts,result.posts),nextCursor:result.nextCursor}));
      else setPage(result);
    } catch (e) {
      if(signal.aborted)return;
      // Fail closed on stale followed, blocked, or expired content.
      setPage(initial()); setStory(null);
      if(communityErrorIsUnavailable((e as {statusCode?:number})?.statusCode)) unavailable.current();
      else setError("Could not load Moments. Check your connection and try again.");
    } finally {
      inFlight.current=false; pagingCursor.current=null;
      if(!signal.aborted){setLoading(false);setRefreshing(false);setPaging(false);}
    }
  },[session]);
  useEffect(()=>{
    const controller=new AbortController();
    lifecycle.current=controller;
    inFlight.current=false;write.current=false;
    setPage(initial());setError("");setLoading(true);setPending(null);setCompose(null);setStory(null);
    void load("initial");
    const timer=setInterval(()=>{setNow(Date.now());void load("poll");},30000);
    return ()=>{controller.abort();clearInterval(timer);};
  },[load]);

  useEffect(()=>{if(!story)return;const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[story]);
  const groups=groupCommunityStories(page.stories,now);
  const selectedGroup=story ? groups.find(g=>g.authorId===story.authorId) : undefined;
  const selectedStory=selectedGroup&&story ? selectedGroup.moments[story.index] : undefined;
  const authorAvatar=(item:CommunityMoment,size:number)=> <ProfileAvatar imageUri={item.authorAvatarUrl} displayName={item.authorName} size={size}/>;

  const mutate=async(id:string,operation:(signal:AbortSignal)=>Promise<void>,reloadPage=true) => {
    const signal=lifecycle.current?.signal;
    if (!signal || signal.aborted || write.current) return;
    write.current=true;mutation.current++;setPending(id);
    try {await operation(signal);}
    catch(e){if(!signal.aborted) Alert.alert("Action unavailable","Check your connection and try again.");}
    finally {
      write.current=false;
      if(!signal.aborted){setPending(null);if(reloadPage)void load("refresh");}
    }
  };
  const submit=()=> {
    const value=compose;
    if (!value?.consent||!value.body.trim()||pending) return;
    void mutate("submit",async signal=>{
      await submitCommunityMoment(session,{kind:value.kind,body:value.body.trim(),consent:true},signal);
      if(!signal.aborted){setCompose(null);Alert.alert("Submitted for review","Your Moment will appear to followers only after approval.");}
    });
  };
  const askRemove=(id:string)=>Alert.alert("Remove this Moment?","It will no longer be visible to followers.",[
    {text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>void mutate(id,async signal=>{await removeCommunityMoment(session,id,signal);if(!signal.aborted){setStory(null);setPage(p=>({...p,stories:p.stories.filter(x=>x.id!==id),posts:p.posts.filter(x=>x.id!==id),submissions:p.submissions.filter(x=>x.id!==id)}));}})}
  ]);
  const options=(item:CommunityMoment)=> {
    if(item.authorId===session.user.id){askRemove(item.id);return;}
    Alert.alert("Moment options",undefined,[
      {text:"Report",onPress:()=>Alert.alert("Report this Moment?","It will be hidden for you and sent for review.",[{text:"Cancel",style:"cancel"},{text:"Report",style:"destructive",onPress:()=>void mutate(item.id,async signal=>{await reportCommunityMoment(session,item.id,signal);if(!signal.aborted){setStory(null);setPage(p=>({...p,stories:p.stories.filter(x=>x.id!==item.id),posts:p.posts.filter(x=>x.id!==item.id)}));}})}])},
      {text:"Block account",style:"destructive",onPress:()=>Alert.alert("Block this person?","Their Moments and contact will be restricted.",[{text:"Cancel",style:"cancel"},{text:"Block",style:"destructive",onPress:()=>void mutate(item.id,async signal=>{await blockUser(session,item.authorId);if(!signal.aborted){setStory(null);setPage(p=>({...p,stories:p.stories.filter(x=>x.authorId!==item.authorId),posts:p.posts.filter(x=>x.authorId!==item.authorId)}));onBlocked(item.authorId);}})}])},
      {text:"Cancel",style:"cancel"}
    ]);
  };
  const like=(item:CommunityMoment)=>void mutate(item.id,async signal=>{
    const result=await setCommunityMomentLike(session,item.id,!item.liked,signal);
    if(!signal.aborted)setPage(previous=>({...previous,posts:previous.posts.map(post=>post.id===item.id?{...post,...result}:post)}));
  },false);
  const share=()=>{void Share.share({message:communityShareMessage()}).catch(()=>Alert.alert("Share unavailable","Try again later."));};

  const header=<View style={s.header}>
    <View style={s.sectionTitleRow}><View><Text style={s.heading}>Stories</Text><Text style={s.subheading}>24-hour updates from people you follow</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Add a story" onPress={()=>setCompose({kind:"STORY",body:"",consent:false})} style={s.smallAction}><Ionicons name="add" size={20} color={colors.primaryButton}/><Text style={s.smallActionText}>Story</Text></Pressable></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail} accessibilityLabel="Stories from people you follow">
      {groups.map(g=>{const item=g.moments[g.moments.length-1]!;return <Pressable testID="community-story" key={g.authorId} accessibilityRole="button" accessibilityLabel={`View ${item.authorName}'s stories`} onPress={()=>setStory({authorId:g.authorId,index:0})} style={s.storyItem}><View style={s.storyRing}>{authorAvatar(item,58)}</View><Text style={s.storyName} numberOfLines={1} translateContent={false}>{item.authorId===session.user.id?"You":item.authorName}</Text></Pressable>;})}
      {!groups.length?<View testID="community-no-stories" style={s.emptyRail}><Ionicons name="albums-outline" size={24} color={colors.textMuted}/><Text style={s.emptyText}>No new stories yet.</Text></View>:null}
    </ScrollView>
    <View style={s.divider}/>
    <View style={s.sectionTitleRow}><View><Text style={s.heading}>Moments</Text><Text style={s.subheading}>Recent posts from your circle</Text></View>
      <Pressable testID="community-compose-post" accessibilityRole="button" onPress={()=>setCompose({kind:"POST",body:"",consent:false})} style={s.primaryAction}><Ionicons name="add" size={20} color={colors.white}/><Text style={s.primaryText}>Post</Text></Pressable></View>
    {page.submissions.length>0?<View style={s.submissions}><Text style={s.submissionsTitle}>Your submissions</Text>{page.submissions.map(item=><View key={item.id} style={s.submissionRow}><View style={{flex:1}}><Text style={s.submissionStatus}>{item.status==="PENDING"?"Awaiting review":"Not approved"}</Text><Text translateContent={false} numberOfLines={2} style={s.submissionBody}>{item.body}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Remove submission" onPress={()=>askRemove(item.id)} disabled={!!pending} style={s.iconButton}><Ionicons name="trash-outline" size={20} color={colors.textMuted}/></Pressable></View>)}</View>:null}
  </View>;

  return <View style={s.root}>
    {loading?<View style={s.loading}><ActivityIndicator size="large" color={colors.primaryButton}/><Text style={s.subheading}>Loading your Moments…</Text></View>:error?<View style={s.empty}><Ionicons name="cloud-offline-outline" color={colors.textMuted} size={38}/><Text style={s.emptyTitle}>Moments unavailable</Text><Text style={s.emptyText}>{error}</Text><Pressable accessibilityRole="button" style={s.primaryAction} onPress={()=>void load("refresh")}><Text style={s.primaryText}>Retry</Text></Pressable></View>:
      <FlatList testID="community-feed" data={page.posts} keyExtractor={item=>item.id} style={{flex:1}} contentContainerStyle={[s.list,{width:maxWidth,alignSelf:"center"}]}
        ListHeaderComponent={header} onRefresh={()=>void load("refresh")} refreshing={refreshing} onEndReached={()=>void load("page")} onEndReachedThreshold={0.35}
        ListFooterComponent={paging?<ActivityIndicator color={colors.primaryButton}/>:undefined}
        ListEmptyComponent={<View testID="community-no-posts" style={s.empty}><View style={s.emptyIcon}><Ionicons name="heart-outline" size={32} color={colors.primaryButton}/></View><Text style={s.emptyTitle}>Your circle starts here</Text><Text style={s.emptyText}>Follow people in Connect. Their approved posts will appear here.</Text>{onFindPeople?<Pressable accessibilityRole="button" onPress={onFindPeople} style={s.primaryAction}><Text style={s.primaryText}>Find people</Text></Pressable>:null}</View>}
        renderItem={({item})=><View testID="community-post" style={s.card}><View style={s.authorRow}>{authorAvatar(item,42)}<View style={{flex:1,minWidth:0}}><Text style={s.authorName} numberOfLines={1} translateContent={false}>{item.authorName}</Text><Text style={s.timestamp} translateContent={false}>{new Date(item.publishedAt).toLocaleString()}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Moment options" style={s.iconButton} onPress={()=>options(item)} disabled={!!pending}><Ionicons name="ellipsis-horizontal" color={colors.textPrimary} size={23}/></Pressable></View><Text selectable translateContent={false} style={s.body}>{item.body}</Text><View style={s.actions}><Pressable testID="community-like-button" accessibilityRole="button" accessibilityLabel={item.liked?"Unlike post":"Like post"} accessibilityState={{selected:item.liked,disabled:!!pending}} onPress={()=>like(item)} disabled={!!pending} style={s.actionButton}><Ionicons name={item.liked?"heart":"heart-outline"} size={25} color={item.liked?colors.primaryButton:colors.textPrimary}/><Text style={[s.actionText,item.liked&&{color:colors.primaryButton}]} translateContent={false}>{item.likeCount}</Text></Pressable><Pressable testID="community-share-button" accessibilityRole="button" accessibilityLabel="Share UOkay link" style={s.actionButton} onPress={share}><Ionicons name="share-social-outline" size={23} color={colors.textPrimary}/><Text style={s.actionText}>Share</Text></Pressable></View></View>}/>}
    {selectedStory&&story?<Modal transparent animationType="fade" onRequestClose={()=>setStory(null)}><View style={s.modalBackdrop}><View style={[s.storyViewer,{maxWidth}]}><View style={s.progress}>{selectedGroup!.moments.map((x,i)=><View key={x.id} style={[s.progressSegment,i<=story.index&&s.progressActive]}/>)}</View><View style={s.authorRow}>{authorAvatar(selectedStory,42)}<Text style={[s.authorName,{flex:1}]} translateContent={false} numberOfLines={1}>{selectedStory.authorName}</Text><Pressable accessibilityRole="button" accessibilityLabel="Story options" onPress={()=>options(selectedStory)} style={s.iconButton}><Ionicons name="ellipsis-horizontal" size={22} color={colors.textPrimary}/></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Close story" onPress={()=>setStory(null)} style={s.iconButton}><Ionicons name="close" size={25} color={colors.textPrimary}/></Pressable></View><ScrollView contentContainerStyle={s.storyTextWrap}><Text translateContent={false} style={s.storyText}>{selectedStory.body}</Text></ScrollView><View style={s.storyNav}><Pressable accessibilityRole="button" accessibilityLabel="Previous story" disabled={story.index===0} onPress={()=>setStory(x=>x?{...x,index:Math.max(0,x.index-1)}:null)} style={s.iconButton}><Ionicons name="chevron-back" size={24} color={story.index===0?colors.textMuted:colors.primaryButton}/></Pressable><Text style={s.timestamp}>Story</Text><Pressable accessibilityRole="button" accessibilityLabel="Next story" onPress={()=>{if(story.index+1>=selectedGroup!.moments.length)setStory(null);else setStory({...story,index:story.index+1});}} style={s.iconButton}><Ionicons name="chevron-forward" size={24} color={colors.primaryButton}/></Pressable></View></View></View></Modal>:null}
    {compose?<Modal transparent animationType="slide" onRequestClose={()=>{if(!pending)setCompose(null);}}><View style={s.modalBackdrop}><View style={[s.composer,{maxWidth}]}><View style={s.sectionTitleRow}><Text style={s.heading}>{compose.kind==="STORY"?"New story":"New post"}</Text><Pressable accessibilityRole="button" accessibilityLabel="Close composer" disabled={!!pending} onPress={()=>setCompose(null)} style={s.iconButton}><Ionicons name="close" size={24} color={colors.textPrimary}/></Pressable></View><Text style={s.subheading}>Only followers can see approved Moments.</Text><TextInput testID="community-text" value={compose.body} onChangeText={body=>setCompose(prev=>prev?{...prev,body}:null)} placeholder="What would you like to share?" multiline maxLength={compose.kind==="STORY"?300:1000} style={s.input} accessibilityLabel="Moment text"/><View style={s.sectionTitleRow}><Text style={s.timestamp} translateContent={false}>{compose.body.length}/{compose.kind==="STORY"?300:1000}</Text></View><Pressable accessibilityRole="checkbox" accessibilityState={{checked:compose.consent}} onPress={()=>setCompose(prev=>prev?{...prev,consent:!prev.consent}:null)} style={s.consent}><Ionicons name={compose.consent?"checkbox":"square-outline"} size={22} color={colors.primaryButton}/><Text style={s.consentCopy}>This is my content. I choose to share it with followers after review and won't include private information.</Text></Pressable><Pressable testID="community-submit" accessibilityRole="button" disabled={!compose.consent||!compose.body.trim()||!!pending} onPress={submit} style={[s.primaryAction,{justifyContent:"center"},(!compose.consent||!compose.body.trim()||pending)&&{opacity:.45}]}><Text style={s.primaryText}>{pending==="submit"?"Submitting…":"Submit for review"}</Text></Pressable></View></View></Modal>:null}
  </View>;
}

const s=StyleSheet.create({
 root:{flex:1,backgroundColor:colors.background,minHeight:0},
 list:{paddingHorizontal:spacing.large,paddingBottom:32,gap:12},
 header:{gap:12,paddingTop:10,paddingBottom:2},
 sectionTitleRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:8},
 heading:{fontSize:22,fontWeight:"800",color:colors.textPrimary,letterSpacing:-.5},
 subheading:{fontSize:12,color:colors.textSecondary,marginTop:3},
 smallAction:{minHeight:44,flexDirection:"row",gap:4,alignItems:"center",paddingHorizontal:12,borderWidth:1,borderColor:colors.pinkBorder,borderRadius:radius.pill,backgroundColor:colors.pinkSurfaceSoft},
 smallActionText:{color:colors.primaryButton,fontWeight:"700",fontSize:13},
 primaryAction:{minHeight:44,flexDirection:"row",gap:5,alignItems:"center",backgroundColor:colors.primaryButton,paddingHorizontal:15,borderRadius:radius.pill},
 primaryText:{color:colors.white,fontSize:14,fontWeight:"700"},
 rail:{gap:16,minHeight:88,paddingVertical:3,alignItems:"center"},
 storyItem:{width:75,alignItems:"center",gap:5},
 storyRing:{padding:3,borderWidth:2,borderColor:colors.primary,borderRadius:40,backgroundColor:colors.white},
 storyName:{color:colors.textPrimary,fontWeight:"600",fontSize:12,maxWidth:75},
 emptyRail:{flexDirection:"row",alignItems:"center",gap:10,padding:12,borderRadius:radius.small,backgroundColor:colors.white,borderWidth:1,borderColor:colors.border},
 divider:{height:1,backgroundColor:colors.divider},
 card:{backgroundColor:colors.white,borderWidth:1,borderColor:colors.border,borderRadius:16,padding:15,gap:14},
 authorRow:{flexDirection:"row",alignItems:"center",gap:10},
 authorName:{fontSize:16,fontWeight:"700",color:colors.textPrimary},
 timestamp:{fontSize:11,color:colors.textMuted,marginTop:3},
 iconButton:{width:44,height:44,alignItems:"center",justifyContent:"center"},
 body:{fontSize:16,color:colors.textPrimary,lineHeight:24},
 actions:{flexDirection:"row",alignItems:"center",gap:20,borderTopWidth:1,borderColor:colors.divider,paddingTop:5},
 actionButton:{flexDirection:"row",alignItems:"center",gap:7,minHeight:44,paddingHorizontal:4},
 actionText:{fontSize:13,color:colors.textPrimary,fontWeight:"600"},
 empty:{alignItems:"center",backgroundColor:colors.white,borderColor:colors.border,borderWidth:1,borderRadius:18,padding:24,gap:10,marginVertical:12},
 emptyIcon:{width:62,height:62,borderRadius:31,backgroundColor:colors.pinkSurface,alignItems:"center",justifyContent:"center"},
 emptyTitle:{textAlign:"center",fontSize:18,fontWeight:"800",color:colors.textPrimary},
 emptyText:{textAlign:"center",fontSize:14,lineHeight:20,color:colors.textSecondary},
 loading:{flex:1,alignItems:"center",justifyContent:"center",gap:10},
 submissions:{gap:5,backgroundColor:colors.lavenderSurface,padding:12,borderRadius:12},
 submissionsTitle:{fontWeight:"700",color:colors.textPrimary},
 submissionRow:{flexDirection:"row",alignItems:"center",paddingVertical:5},
 submissionStatus:{fontWeight:"700",fontSize:12,color:colors.secondaryPressed},
 submissionBody:{color:colors.textPrimary,fontSize:14},
 modalBackdrop:{flex:1,backgroundColor:colors.scrim,justifyContent:"center",alignItems:"center",padding:18},
 storyViewer:{width:"100%",maxHeight:"90%",backgroundColor:colors.pinkSurfaceSoft,borderRadius:24,padding:18,gap:14},
 progress:{flexDirection:"row",gap:5},
 progressSegment:{flex:1,height:3,borderRadius:2,backgroundColor:colors.border},
 progressActive:{backgroundColor:colors.primary},
 storyTextWrap:{minHeight:240,justifyContent:"center",paddingVertical:22},
 storyText:{fontSize:26,fontWeight:"700",lineHeight:36,color:colors.textPrimary,textAlign:"center"},
 storyNav:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},
 composer:{width:"100%",backgroundColor:colors.white,padding:18,borderRadius:20,gap:12},
 input:{minHeight:140,maxHeight:240,padding:12,borderWidth:1,borderColor:colors.inputBorder,borderRadius:12,textAlignVertical:"top",fontSize:16,color:colors.textPrimary},
 consent:{flexDirection:"row",alignItems:"center",minHeight:48,gap:10},
 consentCopy:{flex:1,fontSize:13,lineHeight:19,color:colors.textSecondary},
});
