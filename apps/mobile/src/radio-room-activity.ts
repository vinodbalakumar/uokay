type RoomMember = { user: { id: string; nickname: string } };

/** Creates a notice only for members present in the latest server room snapshot. */
export function radioRoomJoinNotice(previousIds: ReadonlySet<string>, currentMembers: readonly RoomMember[], selfId: string): string {
  const joined = currentMembers.filter(member => member.user.id !== selfId && !previousIds.has(member.user.id));
  if (!joined.length) return "";
  if (joined.length === 1) return `${joined[0].user.nickname} joined live!`;
  if (joined.length === 2) return `${joined[0].user.nickname} and ${joined[1].user.nickname} joined live!`;
  return `${joined.length} people joined live!`;
}
