import type {CurrentHostedRoom,LanguageCatalogueEntry} from "./services/api";
import type {LiveRoomSummary} from "@uokay/contracts";
export function eligibleRoomLanguages(entries:readonly LanguageCatalogueEntry[]){
 const names=new Set<string>();
 return entries.filter(entry=>{
   const value=entry.englishName.trim();
   if(!entry.id||Array.from(value).length<2||Array.from(value).length>32||names.has(value))return false;
   names.add(value);return true;
 });
}
export function searchRoomLanguages(entries:readonly LanguageCatalogueEntry[],query:string){
 const term=query.trim().toLocaleLowerCase();
 return eligibleRoomLanguages(entries).filter(entry=>!term||[entry.englishName,entry.nativeName,entry.code,...(entry.aliases??[])].some(value=>value.toLocaleLowerCase().includes(term)));
}
export function selectedRoomLanguage(entries:readonly LanguageCatalogueEntry[],id:string){
 return eligibleRoomLanguages(entries).find(entry=>entry.id===id)?.englishName.trim()??null;
}
export const roomTitleLength=(title:string)=>Array.from(title.trim()).length;
export function validRadioRoomTitle(title:string){const length=roomTitleLength(title);return length>=3&&length<=60;}
export function ownLiveRoom(rooms:readonly LiveRoomSummary[],userId:string){return rooms.find(room=>room.status==="LIVE"&&room.host.id===userId)??null;}

export type RadioEditorCapability={state:"ready"|"legacy"|"unknown";owned:CurrentHostedRoom|null};
/** Never infer write capability from an empty/filtered public directory or an arbitrary response. */
export function parseRadioEditorCapability(value:unknown):RadioEditorCapability{
 if(!value||typeof value!=="object")return {state:"unknown",owned:null};
 const envelope=value as {editorVersion?:unknown;currentRoom?:unknown};
 if(envelope.editorVersion!==1){
  // Older owner endpoint can expose metadata for browsing, not permission to mutate.
  return {state:"legacy",owned:isOwnedMetadata(value)?value:null};
 }
 if(envelope.currentRoom===null)return {state:"ready",owned:null};
 return isOwnedMetadata(envelope.currentRoom)&&Array.isArray(envelope.currentRoom.interestIds)?{state:"ready",owned:envelope.currentRoom}:{state:"unknown",owned:null};
}
function isOwnedMetadata(value:unknown):value is CurrentHostedRoom{
 if(!value||typeof value!=="object")return false;
 const row=value as Record<string,unknown>;
 return typeof row.id==="string"&&row.id.length>0&&typeof row.title==="string"&&typeof row.language==="string"&&typeof row.category==="string"&&row.status==="LIVE";
}
export function radioEditorFailure(statusCode?:number):RadioEditorCapability{
 // A 404 can mean a missing older route, never permission to create. 400/500/auth/network mean unknown.
 return {state:statusCode===404?"legacy":"unknown",owned:null};
}
export function radioEditorCanSubmit(capability:RadioEditorCapability|null,hasLanguage:boolean,hasInterests:boolean,validTitle:boolean,busy:boolean,conflict:boolean){
 return capability?.state==="ready"&&(!capability.owned||capability.owned.category==="RADIO")&&(!conflict||capability.owned?.category==="RADIO")&&hasLanguage&&hasInterests&&validTitle&&!busy;
}
