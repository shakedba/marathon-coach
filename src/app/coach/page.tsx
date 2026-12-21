import { CoachChat } from "@/components/CoachChat";
import { Setup } from "@/components/Setup";
import { dbConfigured } from "@/lib/data";
import { getLang } from "@/lib/lang";

export const dynamic = "force-dynamic";

/** Coach chat: plan changes in words. Claude proposes, the athlete approves here; nothing changes without the tap. */
export default async function CoachPage() {
  const lang = await getLang();
  const he = lang === "he";
  if (!dbConfigured()) return <Setup />;
  const enabled = !!process.env.ANTHROPIC_API_KEY;
  return (
    <>
      <h1>{he ? "צ'אט עם המאמן" : "Coach chat"}</h1>
      {enabled ? (
        <CoachChat lang={lang} />
      ) : (
        <div className="card">
          <p>{he ? "הצ'אט כבוי: צריך להגדיר ANTHROPIC_API_KEY במשתני הסביבה של Vercel." : "The chat is off: set ANTHROPIC_API_KEY in the Vercel environment variables."}</p>
        </div>
      )}
    </>
  );
}
