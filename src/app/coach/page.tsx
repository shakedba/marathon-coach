import { redirect } from "next/navigation";

/** The coach is a bubble on every page now (CoachBubble); old links open the home page. */
export default function CoachPage() {
  redirect("/");
}
