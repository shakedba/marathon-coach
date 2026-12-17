import { decideProposal } from "@/app/actions";
import { pick, tr } from "@/lib/i18n";
import { ActionForm, SubmitButton } from "./ActionForm";
import { MoveOffer } from "./MoveOffer";
import type { Lang, Proposal } from "@/lib/types";

/** `moves`: per proposal, the later days its skipped session can be moved to (see proposalMoves). */
export function Proposals({ items, lang, today, moves = {} }: {
  items: { id: number; proposal: Proposal }[]; lang: Lang; today: string; moves?: Record<number, { date: string; warn: boolean }[]>;
}) {
  const t = tr(lang);
  const he = lang === "he";
  if (!items.length) return null;
  return (
    <>
      {items.map(({ id, proposal }) => (
        <div className="card" key={id} style={{ borderColor: "var(--accent)" }}>
          <div className="tag">{t("pending")}</div>
          <p style={{ margin: "8px 0" }}><b>{pick(lang, proposal.summary)}</b></p>
          {proposal.changes.length > 0 && (
            <table>
              <tbody>
                {proposal.changes.map((c) => (
                  <tr key={c.date}>
                    <td className="ltr">{c.date.slice(5)}</td>
                    <td>{pick(lang, c.from.title)} → <b>{pick(lang, c.to.title)}</b><div className="muted">{pick(lang, c.why)}</div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <MoveOffer
            from={proposal.trigger.date}
            targets={moves[id] ?? []}
            today={today}
            lang={lang}
            href={(to) => `/day/${proposal.trigger.date}?edit=postpone-${to}#edit-preview`}
            title={proposal.changes.length ? (he ? "או לבחור יום בעצמך:" : "Or pick the day yourself:") : undefined}
          />
          <ActionForm action={decideProposal} success={{ accept: t("fb_accepted"), reject: t("fb_rejected") }} error={t("fb_failed")} className="row" style={{ marginTop: 10 }}>
            <input type="hidden" name="id" value={id} />
            {proposal.changes.length > 0 ? (
              <>
                <SubmitButton primary name="decision" value="accept">{t("accept")}</SubmitButton>
                <SubmitButton name="decision" value="reject">{t("reject")}</SubmitButton>
              </>
            ) : (
              <SubmitButton name="decision" value="accept">OK</SubmitButton>
            )}
          </ActionForm>
        </div>
      ))}
    </>
  );
}
