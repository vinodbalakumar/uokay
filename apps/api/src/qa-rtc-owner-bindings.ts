import { readFile } from "node:fs/promises";
import { isAbsolute } from "node:path";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const phone = /^\+[1-9]\d{6,14}$/;

type Binding = { userId: string; phoneE164: string };

// This is an RTC-only scope: never consume or expose these bindings in OTP,
// payment, account enrollment, user mutation or any other authorization path.
export async function readQaRtcOwnerBindings(path: string, pair: readonly string[]): Promise<Binding[]> {
  if (!isAbsolute(path)) throw new Error("Invalid RTC QA owner bindings");
  const text = await readFile(path, "utf8");
  if (Buffer.byteLength(text, "utf8") > 4096) throw new Error("Invalid RTC QA owner bindings");
  const parsed: unknown = JSON.parse(text);
  if (!parsed || typeof parsed !== "object" || Object.keys(parsed).sort().join(",") !== "accounts,scope" ||
      (parsed as { scope?: unknown }).scope !== "QA_RTC_PAIR_ONLY") throw new Error("Invalid RTC QA owner bindings");
  const records = (parsed as { accounts?: unknown }).accounts;
  if (!Array.isArray(records) || records.length !== 2 || pair.length !== 2 || pair[0] === pair[1]) throw new Error("Invalid RTC QA owner bindings");
  const bindings = records.map((row: unknown): Binding => {
    if (!row || typeof row !== "object" || Object.keys(row).sort().join(",") !== "phoneE164,userId") throw new Error("Invalid RTC QA owner bindings");
    const { userId, phoneE164 } = row as Partial<Binding>;
    if (typeof userId !== "string" || !uuid.test(userId) || !pair.includes(userId) || typeof phoneE164 !== "string" || !phone.test(phoneE164)) throw new Error("Invalid RTC QA owner bindings");
    return { userId, phoneE164 };
  });
  if (new Set(bindings.map(row => row.userId)).size !== 2 || new Set(bindings.map(row => row.phoneE164)).size !== 2) throw new Error("Invalid RTC QA owner bindings");
  return bindings;
}
