/** Canonical reservation identity, not a claim of lookalike/spoof protection. */
export function hostNameKey(name:string):string {
 return name.normalize("NFKC").trim().replace(/\s+/gu," ").toLowerCase().replace(/ß/gu,"ss").replace(/ς/gu,"σ").normalize("NFKC");
}
export function legacyHostNameCollisions(rows:readonly {id:string;displayName:string}[]){
 const grouped=new Map<string,string[]>();
 for(const row of rows){const key=hostNameKey(row.displayName);grouped.set(key,[...(grouped.get(key)??[]),row.id]);}
 return [...grouped].filter(([key,ids])=>!key||ids.length>1).map(([key,ids])=>({key,ids}));
}
