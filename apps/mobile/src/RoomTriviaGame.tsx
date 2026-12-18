import { Ionicons } from "@expo/vector-icons";
import type { AuthSession, RoomTriviaGame as RoomTriviaGameView, RoomTriviaHistoryItem } from "@uokay/contracts";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { LocalizedPressable as Pressable, LocalizedText as Text } from "./localization";
import { advanceRoomTriviaGame, ApiRequestError, getRoomTriviaGame, getRoomTriviaHistory, startRoomTriviaGame, submitRoomTriviaAnswer } from "./services/api";
import { colors, radius } from "./theme";

export function RoomTriviaGame({ session, roomId, isHost, isMember, roomLive }: { session: AuthSession; roomId: string; isHost: boolean; isMember: boolean; roomLive: boolean }) {
  const [game, setGame] = useState<RoomTriviaGameView | null>(null);
  const [history, setHistory] = useState<RoomTriviaHistoryItem[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState(false);
  const [now, setNow] = useState(Date.now());
  const inFlight = useRef(false);

  const refresh = useCallback(async (showLoading = false) => {
    if (inFlight.current || !isMember) return;
    inFlight.current = true;
    if (showLoading) setLoading(true);
    try {
      const [current, recent] = await Promise.all([getRoomTriviaGame(session, roomId), getRoomTriviaHistory(session, roomId)]);
      setGame(current); setHistory(recent); setError("");
    }
    catch (e) { setError(e instanceof ApiRequestError ? e.message : "Could not refresh this room game."); }
    finally { inFlight.current = false; setLoading(false); }
  }, [session, roomId, isMember]);

  useEffect(() => { void refresh(true); }, [refresh]);
  useEffect(() => {
    if (!roomLive || !isMember) return;
    const poll = setInterval(() => void refresh(), 2500);
    const clock = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(clock); };
  }, [refresh, roomLive, isMember]);

  async function perform(operation: () => Promise<RoomTriviaGameView>) {
    setAction(true); setError("");
    try { setGame(await operation()); }
    catch (e) { setError(e instanceof ApiRequestError ? e.message : "The game action failed. Refresh and try again."); void refresh(); }
    finally { setAction(false); }
  }

  const currentPlayer = game?.players.find((player) => player.userId === session.user.id);
  const secondsLeft = game?.status === "IN_PROGRESS" ? Math.max(0, Math.ceil((new Date(game.roundEndsAt).getTime() - now) / 1000)) : 0;
  const sortedPlayers = [...(game?.players ?? [])].sort((a, b) => a.teamNumber - b.teamNumber || b.score - a.score || a.nickname.localeCompare(b.nickname));

  return <View style={styles.card}>
    <View style={styles.header}><View style={styles.icon}><Ionicons name="help-circle-outline" size={21} color={colors.primaryButton} /></View><View style={{ flex: 1 }}><Text style={styles.eyebrow}>ROOM GAME · TRIVIA</Text><Text style={styles.title}>Play together</Text></View><Text style={styles.simTag}>LOCAL</Text></View>
    <Text style={styles.body}>Five short rounds. Correct answers earn one point. No credits, purchases, or prizes. The game works without audio media.</Text>
    {error ? <View accessibilityRole="alert" style={styles.error}><Ionicons name="alert-circle-outline" size={16} color={colors.error} /><Text style={styles.errorText}>{error}</Text></View> : null}
    {loading && !game ? <View style={styles.loading}><ActivityIndicator color={colors.primaryButton} /><Text style={styles.muted}>Checking room game…</Text></View> : !isMember ? <Text style={styles.muted}>Join the room to play.</Text> : !game ? <View style={styles.empty}><Text style={styles.body}>No trivia game has started in this room.</Text>{isHost && roomLive ? <ActionButton label="Start trivia · 25 seconds per round" icon="play" disabled={action} onPress={() => void perform(() => startRoomTriviaGame(session, roomId))} /> : <Text style={styles.muted}>The host can start when at least two people are in the room.</Text>}</View> : <>
      <View style={styles.roundRow}><Text style={styles.round}>{game.status === "COMPLETED" ? "FINAL SCORES" : `ROUND ${game.roundNumber} OF ${game.totalRounds}`}</Text>{game.status === "IN_PROGRESS" ? <Text style={[styles.timer, secondsLeft <= 5 && styles.timerLow]}>{game.reveal ? "ANSWERS IN" : `${secondsLeft}s`}</Text> : null}</View>
      <View style={styles.teamScores}>{game.teams.map((team) => <View key={team.teamNumber} accessibilityLabel={`Team ${team.teamNumber}: ${team.score} points${team.winner ? ", winner" : ""}`} style={[styles.teamCard, team.winner && styles.teamWinner]}><Text style={styles.teamName}>TEAM {team.teamNumber}{team.winner ? " · WINNER" : ""}</Text><Text style={styles.teamScore}>{team.score}</Text></View>)}</View>
      {game.question ? <>
        <Text style={styles.question}>{game.question.prompt}</Text>
        {game.question.options.map((option, index) => {
          const chosen = game.myAnswer === index;
          const correct = game.reveal && game.correctOptionIndex === index;
          const wrongChosen = game.reveal && chosen && !correct;
          return <Pressable key={`${game.question?.id}-${index}`} accessibilityRole="button" accessibilityState={{ disabled: game.status !== "IN_PROGRESS" || game.reveal || game.myAnswer !== null || !currentPlayer }} disabled={game.status !== "IN_PROGRESS" || game.reveal || game.myAnswer !== null || !currentPlayer || action} onPress={() => void perform(() => submitRoomTriviaAnswer(session, roomId, index))} style={[styles.option, chosen && styles.optionChosen, correct && styles.optionCorrect, wrongChosen && styles.optionWrong]}><Text style={[styles.optionIndex, correct && styles.optionIndexCorrect]}>{String.fromCharCode(65 + index)}</Text><Text style={[styles.optionText, correct && styles.optionTextCorrect]}>{option}</Text>{chosen ? <Ionicons name="checkmark-circle" size={19} color={wrongChosen ? colors.error : colors.primaryButton} /> : correct ? <Ionicons name="checkmark-circle" size={19} color={colors.success} /> : null}</Pressable>;
        })}
        {!currentPlayer ? <Text style={styles.muted}>You joined after this game began, so you can watch the scores but cannot answer.</Text> : game.myAnswer !== null && !game.reveal ? <Text style={styles.muted}>Answer locked in. Waiting for other players…</Text> : game.reveal && game.status === "IN_PROGRESS" ? <Text style={styles.feedback}>{game.myAnswer === game.correctOptionIndex ? "Correct!" : game.myAnswer === null ? "Round time is up." : "Good try. The highlighted answer is correct."}</Text> : null}
      </> : null}
      <View style={styles.scoreHeader}><Text style={styles.scoreTitle}>Scoreboard</Text><Text style={styles.muted}>{game.players.filter((player) => player.answeredCurrentRound).length}/{game.players.length} answered</Text></View>
      {sortedPlayers.map((player, index) => <View key={player.userId} style={styles.player}><Text style={styles.rank}>{index + 1}</Text><Text style={styles.teamTag}>T{player.teamNumber}</Text><Text numberOfLines={1} style={styles.playerName}>{player.nickname}{player.userId === session.user.id ? " · You" : ""}</Text><Text style={styles.score}>{player.score}</Text></View>)}
      {game.status === "IN_PROGRESS" && game.reveal && isHost ? <ActionButton label={game.roundNumber === game.totalRounds ? "Finish game" : "Next round"} icon="arrow-forward" disabled={action} onPress={() => void perform(() => advanceRoomTriviaGame(session, roomId))} /> : null}
      {game.status === "COMPLETED" && isHost && roomLive ? <ActionButton label="Play another game" icon="refresh-outline" disabled={action} onPress={() => void perform(() => startRoomTriviaGame(session, roomId))} /> : null}
      {game.status === "IN_PROGRESS" && game.reveal && !isHost ? <Text style={styles.muted}>The host will move the game to the next round.</Text> : null}
      {game.status === "IN_PROGRESS" && !game.reveal ? <Pressable accessibilityRole="button" onPress={() => void refresh(true)} style={styles.refresh}><Ionicons name="refresh-outline" size={16} color={colors.primaryButton} /><Text style={styles.refreshText}>Refresh scores</Text></Pressable> : null}
    </>}
    {history.length > 0 ? <View style={styles.history}><Text style={styles.scoreTitle}>Recent room games</Text>{history.map((item) => <View key={item.id} style={styles.historyRow}><View style={{ flex: 1 }}><Text style={styles.playerName}>{new Date(item.createdAt).toLocaleDateString()} · {item.playerCount} players</Text><Text style={styles.muted}>{item.roundNumber} of {item.totalRounds} rounds completed</Text></View><Text style={styles.historyResult}>{item.teams.find((team) => team.winner) ? `Team ${item.teams.find((team) => team.winner)?.teamNumber} won` : "Draw"}</Text></View>)}</View> : null}
  </View>;
}

function ActionButton({ label, icon, disabled, onPress }: { label: string; icon: keyof typeof Ionicons.glyphMap; disabled: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.action, disabled && { opacity: 0.5 }]}><Ionicons name={icon} size={18} color={colors.textPrimary} /><Text style={styles.actionText}>{label}</Text></Pressable>;
}

const styles = StyleSheet.create({
  card: { gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: radius.card, backgroundColor: colors.white },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 40, height: 40, alignItems: "center", justifyContent: "center", borderRadius: 13, backgroundColor: colors.pinkSurface },
  eyebrow: { color: colors.primaryButton, fontSize: 9, letterSpacing: 1.1, fontWeight: "800" },
  title: { color: colors.textPrimary, fontSize: 17, fontWeight: "800" },
  simTag: { color: colors.accent, fontSize: 9, letterSpacing: 0.8, fontWeight: "800", borderWidth: 1, borderColor: colors.border, borderRadius: 20, paddingHorizontal: 8, paddingVertical: 5 },
  body: { color: colors.textSecondary, fontSize: 12, lineHeight: 18 },
  error: { flexDirection: "row", alignItems: "flex-start", gap: 7, borderRadius: 10, backgroundColor: colors.errorSurface, padding: 10 },
  errorText: { flex: 1, color: colors.error, fontSize: 12, lineHeight: 17 },
  loading: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  muted: { color: colors.textMuted, fontSize: 12, lineHeight: 18 },
  empty: { gap: 12 },
  roundRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderColor: colors.border, paddingTop: 12 },
  round: { color: colors.primaryButton, fontSize: 10, letterSpacing: 1, fontWeight: "900" },
  timer: { color: colors.textPrimary, fontSize: 12, fontWeight: "800" },
  timerLow: { color: colors.error },
  question: { color: colors.textPrimary, fontSize: 19, lineHeight: 26, fontWeight: "800", marginTop: 3 },
  option: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9, backgroundColor: colors.white },
  optionChosen: { borderColor: colors.primaryButton, backgroundColor: colors.pinkSurface },
  optionCorrect: { borderColor: colors.success, backgroundColor: colors.successSurface },
  optionWrong: { borderColor: colors.error, backgroundColor: colors.errorSurface },
  optionIndex: { width: 24, height: 24, overflow: "hidden", borderRadius: 12, textAlign: "center", textAlignVertical: "center", color: colors.textSecondary, backgroundColor: colors.background, fontSize: 11, fontWeight: "800" },
  optionIndexCorrect: { color: colors.white, backgroundColor: colors.success },
  optionText: { flex: 1, color: colors.textPrimary, fontSize: 13, fontWeight: "600" },
  optionTextCorrect: { color: colors.success, fontWeight: "800" },
  feedback: { color: colors.primaryButton, fontSize: 13, fontWeight: "800" },
  scoreHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderTopWidth: 1, borderColor: colors.border, paddingTop: 12, marginTop: 2 },
  teamScores: { flexDirection: "row", gap: 8 },
  teamCard: { flex: 1, minHeight: 64, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 11, paddingVertical: 8 },
  teamWinner: { borderColor: colors.success, backgroundColor: colors.successSurface },
  teamName: { color: colors.primaryButton, fontSize: 9, fontWeight: "900", letterSpacing: 0.55 },
  teamScore: { color: colors.textPrimary, fontSize: 22, fontWeight: "900" },
  scoreTitle: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  player: { flexDirection: "row", alignItems: "center", gap: 9, minHeight: 31 },
  rank: { width: 22, color: colors.textMuted, textAlign: "center", fontSize: 11, fontWeight: "700" },
  teamTag: { color: colors.accent, fontSize: 9, fontWeight: "900", width: 20 },
  playerName: { flex: 1, color: colors.textSecondary, fontSize: 12, fontWeight: "600" },
  score: { color: colors.primaryButton, fontSize: 13, fontWeight: "900" },
  action: { minHeight: 47, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 13, backgroundColor: colors.primary, paddingHorizontal: 14, paddingVertical: 11 },
  actionText: { color: colors.textPrimary, fontSize: 13, fontWeight: "800" },
  refresh: { alignSelf: "center", flexDirection: "row", alignItems: "center", gap: 6, padding: 8 },
  refreshText: { color: colors.primaryButton, fontSize: 11, fontWeight: "700" },
  history: { gap: 9, borderTopWidth: 1, borderColor: colors.border, paddingTop: 13, marginTop: 4 },
  historyRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40 },
  historyResult: { color: colors.primaryButton, fontSize: 10, fontWeight: "800" },
});
