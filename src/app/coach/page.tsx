import { CoachChat } from "@/components/CoachChat";
import { Setup } from "@/components/Setup";
import * as db from "@/lib/db";
import { dbConfigured } from "@/lib/data";
import { getLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

/**
 * Coach chat: plan changes in words. Claude proposes, the athlete approves here; nothing changes without the tap.
 * Chats are stored: the page opens the latest one (or ?c=<id>; ?c=new starts an empty one).
 */
export default async function CoachPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const lang = await getLang();
  const he = lang === "he";
  if (!dbConfigured()) return <Setup />;
  if (!process.env.ANTHROPIC_API_KEY) {
    return (
      <>
        <h1>{he ? "צ'אט עם המאמן" : "Coach chat"}</h1>
        <div className="card">
          <p>{he ? "הצ'אט כבוי: צריך להגדיר ANTHROPIC_API_KEY במשתני הסביבה של Vercel." : "The chat is off: set ANTHROPIC_API_KEY in the Vercel environment variables."}</p>
        </div>
      </>
    );
  }
  const { c } = await searchParams;
  const chats = await db.coachChats(30);
  const wanted = c === "new" ? null : Number(c) > 0 ? Number(c) : chats[0]?.id ?? null;
  const chat = wanted ? await db.getCoachChat(wanted) : null;
  return (
    <>
      <h1>{he ? "צ'אט עם המאמן" : "Coach chat"}</h1>
      <CoachChat key={chat?.id ?? "new"} lang={lang} chatId={chat?.id ?? null} initialTurns={chat?.turns ?? []} chats={chats} />
    </>
  );
}
