export const WAITING_BUBBLE_SIZE = 58;
const MARGIN = 12;
const BOTTOM_CLEARANCE = 76;
export type BubblePoint = {x:number;y:number};
export function clampWaitingBubble(point:BubblePoint, width:number, height:number):BubblePoint {
  const right = Math.max(0,width-WAITING_BUBBLE_SIZE-MARGIN);
  const bottom = Math.max(0,height-WAITING_BUBBLE_SIZE-BOTTOM_CLEARANCE);
  return {
    x: Math.min(right, Math.max(Math.min(MARGIN,right),point.x)),
    y: Math.min(bottom, Math.max(Math.min(MARGIN,bottom),point.y)),
  };
}
export function isWaitingBubbleDrag(dx:number,dy:number) {
  return Math.abs(dx)>6 || Math.abs(dy)>6;
}
