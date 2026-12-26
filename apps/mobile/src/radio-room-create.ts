import type {LanguageCatalogueEntry} from "./services/api";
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
