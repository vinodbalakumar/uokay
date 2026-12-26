import type {BubblePoint} from "./waiting-bubble-layout";
export function clampActiveCallBubble(point:BubblePoint,bounds:{width:number;height:number},size:{width:number;height:number}):BubblePoint{
 const right=Math.max(0,bounds.width-size.width-12);
 const bottom=Math.max(0,bounds.height-size.height-76);
 return {x:Math.min(right,Math.max(Math.min(12,right),point.x)),y:Math.min(bottom,Math.max(Math.min(12,bottom),point.y))};
}
