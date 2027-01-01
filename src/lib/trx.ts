/**
 * TRX mini app: exercises (animated figure + how-to), sessions and the interval timeline.
 * TRX is offered as an alternative on each planned strength day (see trxAlternative);
 * the schedule itself stays in extras.ts.
 */
import { diffDays, weekStart } from "./dates";
import type { Extra } from "./extras";
import { RACES, TLV_OUTLINE } from "./plan";
import { pick } from "./i18n";
import type { Rig } from "./trx-figure";
import type { Lang, Text } from "./types";

const t = (en: string, he: string): Text => ({ en, he });

export type Area = "legs" | "upper" | "core";

export interface TrxExercise {
  name: Text;
  area: Area;
  target: Text;
  setup: Text; // strap length / position
  steps: Text[];
  cue: Text;
  mistake: Text;
  easier: Text;
  harder: Text;
  /** Done one side at a time (two work blocks). */
  perSide?: boolean;
  /** Static hold rather than reps. */
  hold?: boolean;
  /** Left and right alternate inside one block; one rep is both sides. */
  alternating?: boolean;
  /** Seconds to change sides, when it takes longer than `SWITCH` (a foot in the cradles). */
  switchSec?: number;
  /** Seconds per rep for the time estimate, when slower than `REP_SEC`. */
  repSec?: number;
  rig: Rig;
}

const STAND = 119; // ankle height when the foot is on the floor

export const TRX: Record<string, TrxExercise> = {
  squat: {
    name: t("TRX squat", "סקוואט TRX"),
    area: "legs",
    target: t("Quads, glutes", "ארבע ראשי, ישבן"),
    setup: t("Straps mid-length. Face the anchor, arms straight.", "רצועות באורך בינוני. פנים לעוגן, ידיים ישרות."),
    steps: [
      t("Feet hip-width, hold the handles at chest height with straight arms.", "כפות רגליים ברוחב האגן, אוחזים בידיות בגובה החזה בידיים ישרות."),
      t("Sit back and down until the thighs are about parallel.", "יושבים אחורה ולמטה עד שהירכיים בערך מקבילות לרצפה."),
      t("Push the floor away and stand up. The straps are for balance, not for pulling.", "דוחפים את הרצפה ועולים. הרצועות לאיזון, לא למשיכה."),
    ],
    cue: t("Weight on the whole foot; knees over the toes.", "משקל על כל כף הרגל; ברכיים מעל האצבעות."),
    mistake: t("Pulling yourself up with the arms.", "למשוך את עצמך למעלה עם הידיים."),
    easier: t("Go less deep.", "לרדת פחות עמוק."),
    harder: t("3 s down, pause at the bottom.", "3 שניות ירידה, עצירה למטה."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [80, 67], torso: 0, footN: [84, STAND], footF: [80, STAND], handN: [112, 46], handF: [110, 48] },
      b: { hip: [58, 96], torso: 28, footN: [84, STAND], footF: [80, STAND], handN: [112, 58], handF: [110, 60] },
    },
  },
  bulgarian: {
    name: t("Suspended lunge (Bulgarian)", "לאנג' תלוי (בולגרי)"),
    area: "legs",
    target: t("Glutes, quads, single-leg balance", "ישבן, ארבע ראשי, יציבות על רגל אחת"),
    setup: t("Straps long, both cradles joined at mid-calf height. Face away from the anchor.", "רצועות ארוכות, שתי העריסות מחוברות בגובה אמצע השוק. גב לעוגן."),
    steps: [
      t("Put the back foot in the cradle, hop forward so the front foot is well ahead.", "מכניסים את כף הרגל האחורית לעריסה ומקפצים קדימה כך שהרגל הקדמית רחוקה מספיק."),
      t("Lower straight down; the back knee drops toward the floor.", "יורדים ישר למטה; הברך האחורית יורדת לכיוון הרצפה."),
      t("Drive up through the front heel.", "עולים בדחיפה מעקב הרגל הקדמית."),
    ],
    cue: t("Front knee stays in line with the second toe.", "הברך הקדמית בקו עם האצבע השנייה."),
    mistake: t("Front knee collapsing inward.", "ברך קדמית שקורסת פנימה."),
    easier: t("Hold a wall or chair with one hand.", "להיאחז ביד אחת בקיר או בכיסא."),
    harder: t("Slow 3 s down; a small pause at the bottom.", "ירידה איטית של 3 שניות; עצירה קצרה למטה."),
    perSide: true,
    switchSec: 15,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: -1, elbowF: -1, anchor: [24, 4], strapTo: "foot-far",
      a: { hip: [100, 67], torso: 6, footN: [120, STAND], footF: [66, 90], handN: [106, 70], handF: [104, 70], toeF: 160 },
      b: { hip: [96, 92], torso: 14, footN: [120, STAND], footF: [60, 100], handN: [104, 94], handF: [102, 94], toeF: 160 },
    },
  },
  "hamstring-curl": {
    name: t("Hamstring curl", "כפיפת ברך (ירך אחורית)"),
    area: "legs",
    target: t("Hamstrings, glutes", "ירך אחורית, ישבן"),
    setup: t("Straps at mid-calf height. Lie on your back, heels in the cradles under the anchor.", "רצועות בגובה אמצע השוק. שוכבים על הגב, עקבים בעריסות מתחת לעוגן."),
    steps: [
      t("Arms on the floor, lift the hips so the body is a straight line.", "ידיים על הרצפה, מרימים אגן לקו ישר."),
      t("Keep the hips high and pull the heels toward the glutes.", "משאירים אגן גבוה ומושכים את העקבים לישבן."),
      t("Straighten the legs slowly without dropping the hips.", "מיישרים רגליים לאט בלי להוריד את האגן."),
    ],
    cue: t("Hips stay up the whole time.", "האגן נשאר למעלה כל הזמן."),
    mistake: t("Hips sagging as the legs straighten.", "אגן שצונח כשהרגליים מתיישרות."),
    easier: t("Hip lift only (bridge with heels in the straps).", "רק הרמת אגן (גשר עם העקבים ברצועות)."),
    harder: t("One leg at a time.", "רגל אחת בכל פעם."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [150, 4], strapTo: "feet",
      a: { hip: [72, 101], torso: -108, head: -90, footN: [124, 94], footF: [122, 94], handN: [74, 119], handF: [72, 119], toeN: 20, toeF: 20 },
      b: { hip: [70, 96], torso: -116, head: -90, footN: [108, 100], footF: [106, 100], handN: [74, 119], handF: [72, 119], toeN: 50, toeF: 50 },
    },
  },
  "single-leg-squat": {
    name: t("Single-leg squat (assisted)", "סקוואט על רגל אחת (בעזרה)"),
    area: "legs",
    target: t("Glutes, quads, knee and ankle control", "ישבן, ארבע ראשי, שליטה בברך ובקרסול"),
    setup: t("Straps mid-length. Face the anchor, arms straight.", "רצועות באורך בינוני. פנים לעוגן, ידיים ישרות."),
    steps: [
      t("Stand on one leg, the other leg slightly forward off the floor.", "עומדים על רגל אחת, הרגל השנייה מעט קדימה באוויר."),
      t("Sit back as deep as you control, the free leg reaching forward.", "יושבים אחורה עמוק ככל שיש שליטה, הרגל החופשית נשלחת קדימה."),
      t("Stand up using the straps only as much as needed.", "עולים ונעזרים ברצועות רק כמה שצריך."),
    ],
    cue: t("Slow and controlled; the knee does not wobble.", "לאט ובשליטה; הברך לא מתנדנדת."),
    mistake: t("Dropping fast and bouncing up.", "נפילה מהירה וקפיצה למעלה."),
    easier: t("Go to a quarter depth.", "לרדת רק רבע."),
    harder: t("Less help from the arms.", "פחות עזרה מהידיים."),
    perSide: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [80, 67], torso: 0, footN: [82, STAND], footF: [96, 108], handN: [112, 46], handF: [110, 48], toeF: 120 },
      b: { hip: [60, 98], torso: 30, footN: [82, STAND], footF: [112, 100], handN: [114, 58], handF: [112, 60], toeF: 150 },
    },
  },
  lunge: {
    name: t("TRX forward lunge", "לאנג' קדמי TRX"),
    area: "legs",
    target: t("Glutes, quads, single-leg control", "ישבן, ארבע ראשי, שליטה על רגל אחת"),
    setup: t("Straps mid-length. Back to the anchor, handles at the chest, elbows bent.", "רצועות באורך בינוני. גב לעוגן, ידיות מול החזה, מרפקים כפופים."),
    steps: [
      t("Stand tall with your back to the anchor, holding the handles at the chest.", "עומדים זקוף עם הגב לעוגן ואוחזים בידיות מול החזה."),
      t("Step one foot forward and lower until the back knee is just above the floor.", "דורכים ברגל אחת קדימה ויורדים עד שהברך האחורית ממש מעל הרצפה."),
      t("Push off the front foot back to standing. Same leg for the whole block.", "דוחפים מהרגל הקדמית חזרה לעמידה. אותה רגל לכל הבלוק."),
    ],
    cue: t("Torso upright, front knee over the ankle; the straps only steady you.", "גו זקוף, הברך הקדמית מעל הקרסול; הרצועות רק לייצוב."),
    mistake: t("Leaning into the straps so the arms take the weight.", "להישען על הרצועות כך שהידיים לוקחות את המשקל."),
    easier: t("Shorter step, less depth.", "צעד קצר יותר, ירידה פחות עמוקה."),
    harder: t("3 s down, or step back to standing without a push from the arms.", "3 שניות ירידה, או חזרה לעמידה בלי עזרה מהידיים."),
    perSide: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: -1, elbowF: -1, anchor: [20, 4], strapTo: "hands",
      a: { hip: [80, 67], torso: 8, footN: [82, STAND], footF: [78, STAND], handN: [94, 46], handF: [92, 47] },
      b: { hip: [92, 92], torso: 10, footN: [120, STAND], footF: [76, 114], handN: [106, 70], handF: [104, 71], toeF: 50 },
    },
  },
  "sprinter-start": {
    name: t("Sprinter start", "זינוק אצן"),
    area: "legs",
    target: t("Glutes, hip flexors, running drive", "ישבן, כופפי ירך, דחיפה בריצה"),
    setup: t("Straps mid-length. Face away from the anchor, handles under the armpits, lean forward.", "רצועות באורך בינוני. גב לעוגן, ידיות מתחת לבתי השחי, נשענים קדימה."),
    steps: [
      t("Lean forward into the straps, one foot back like a sprint start.", "נשענים קדימה לתוך הרצועות, רגל אחת אחורה כמו בזינוק."),
      t("Drive the back knee forward and up to hip height while rising onto the toes of the front foot.", "מניפים את הברך האחורית קדימה ולמעלה לגובה האגן ועולים על קצות הרגל הקדמית."),
      t("Return the foot back under control. Same leg for the whole block.", "מחזירים את הרגל אחורה בשליטה. אותה רגל לכל הבלוק."),
    ],
    cue: t("Straight line from the back heel to the head at the start.", "קו ישר מהעקב האחורי לראש בפתיחה."),
    mistake: t("Bending at the waist instead of leaning the whole body.", "כיפוף במותן במקום הטיה של כל הגוף."),
    easier: t("Less lean, smaller knee drive.", "פחות הטיה, הנפת ברך קטנה יותר."),
    harder: t("More lean; add a small hop on the front foot.", "יותר הטיה; קפיצה קטנה על הרגל הקדמית."),
    perSide: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: -1, elbowF: -1, anchor: [20, 4], strapTo: "hands",
      a: { hip: [96, 74], torso: 35, footN: [118, STAND], footF: [62, 116], handN: [112, 52], handF: [110, 53], toeF: 50 },
      b: { hip: [104, 68], torso: 25, footN: [116, 115], footF: [126, 94], handN: [117, 46], handF: [115, 47], toeN: 60 },
    },
  },
  row: {
    name: t("TRX row", "חתירה TRX"),
    area: "upper",
    target: t("Upper back, biceps, posture", "גב עליון, יד קדמית, יציבה"),
    setup: t("Straps short. Face the anchor, lean back with straight arms.", "רצועות קצרות. פנים לעוגן, נשענים לאחור בידיים ישרות."),
    steps: [
      t("Body straight from heels to head, arms straight.", "גוף ישר מהעקבים לראש, ידיים ישרות."),
      t("Pull the chest up to the handles, elbows close to the body.", "מושכים את החזה לידיות, מרפקים צמודים לגוף."),
      t("Lower slowly back to straight arms.", "יורדים לאט חזרה לידיים ישרות."),
    ],
    cue: t("Squeeze the shoulder blades together at the top.", "לכווץ את השכמות זו לזו למעלה."),
    mistake: t("Hips sagging; shrugging the shoulders.", "אגן שצונח; כתפיים שעולות לאוזניים."),
    easier: t("Step back (more upright).", "לצעוד אחורה (גוף זקוף יותר)."),
    harder: t("Walk the feet toward the anchor (more lean).", "לקדם את הרגליים לכיוון העוגן (יותר הטיה)."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [83, 76.5], torso: -35, footN: [114, STAND], footF: [110, STAND], handN: [97, 35], handF: [95, 36] },
      b: { hip: [92, 72], torso: -22, footN: [114, STAND], footF: [110, STAND], handN: [84, 54], handF: [82, 55] },
    },
  },
  "chest-press": {
    name: t("Chest press", "לחיצת חזה"),
    area: "upper",
    target: t("Chest, shoulders, triceps, core", "חזה, כתפיים, יד אחורית, ליבה"),
    setup: t("Straps mid-length. Face away from the anchor, lean forward on straight arms.", "רצועות באורך בינוני. גב לעוגן, נשענים קדימה על ידיים ישרות."),
    steps: [
      t("Body straight, arms in front at chest height.", "גוף ישר, ידיים קדימה בגובה החזה."),
      t("Bend the elbows and lower the chest between the handles.", "מכופפים מרפקים ומורידים את החזה בין הידיות."),
      t("Press back to straight arms, like a standing push-up.", "דוחפים חזרה לידיים ישרות, כמו שכיבת סמיכה בעמידה."),
    ],
    cue: t("Plank the whole body: glutes and belly tight.", "כל הגוף בפלאנק: ישבן ובטן מכווצים."),
    mistake: t("Hips sagging or the straps rubbing the arms.", "אגן שצונח או רצועות שמשפשפות את הידיים."),
    easier: t("Step the feet forward, away from the anchor (more upright).", "לצעוד קדימה, הרחק מהעוגן (זקוף יותר)."),
    harder: t("Walk the feet back toward the anchor (more lean).", "לצעוד אחורה לכיוון העוגן (יותר הטיה)."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [20, 4], strapTo: "hands",
      a: { hip: [104, 74], torso: 30, footN: [80, STAND], footF: [76, STAND], handN: [154, 58], handF: [152, 60] },
      b: { hip: [113, 80], torso: 44, footN: [80, STAND], footF: [76, STAND], handN: [146, 70], handF: [144, 72] },
    },
  },
  "y-fly": {
    name: t("Y-fly", "Y-fly (הרמת ידיים ל-Y)"),
    area: "upper",
    target: t("Rear shoulders, upper back, posture", "כתף אחורית, גב עליון, יציבה"),
    setup: t("Straps short. Face the anchor, lean back a little.", "רצועות קצרות. פנים לעוגן, נשענים מעט לאחור."),
    steps: [
      t("Start like a row with straight arms.", "מתחילים כמו חתירה בידיים ישרות."),
      t("Keep the arms straight and raise them up and out into a Y.", "בידיים ישרות מרימים אותן למעלה ולצדדים בצורת Y."),
      t("Lower slowly.", "יורדים לאט."),
    ],
    cue: t("Thumbs up; the move comes from the shoulder blades.", "אגודלים למעלה; התנועה מהשכמות."),
    mistake: t("Bending the elbows or arching the lower back.", "כיפוף מרפקים או קשת בגב התחתון."),
    easier: t("Stand more upright.", "לעמוד זקוף יותר."),
    harder: t("Lean back more; pause at the top.", "להטות יותר; עצירה למעלה."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [86, 74], torso: -28, footN: [114, STAND], footF: [110, STAND], handN: [104, 31], handF: [102, 32] },
      b: { hip: [94, 70], torso: -16, footN: [114, STAND], footF: [110, STAND], handN: [106, 3], handF: [104, 4] },
    },
  },
  triceps: {
    name: t("Triceps extension", "פשיטת מרפק (יד אחורית)"),
    area: "upper",
    target: t("Triceps, core", "יד אחורית, ליבה"),
    setup: t("Straps mid-length. Face away from the anchor, arms straight in front and up, lean forward.", "רצועות באורך בינוני. גב לעוגן, ידיים ישרות קדימה ולמעלה, נשענים קדימה."),
    steps: [
      t("Body straight, arms straight in front at forehead height.", "גוף ישר, ידיים ישרות קדימה בגובה המצח."),
      t("Bend only the elbows and lower the head toward the hands.", "מכופפים רק את המרפקים ומורידים את הראש לכיוון הידיים."),
      t("Straighten the arms to press back up.", "מיישרים ידיים וחוזרים למעלה."),
    ],
    cue: t("Elbows point forward and stay narrow.", "המרפקים מכוונים קדימה ונשארים צרים."),
    mistake: t("Elbows flaring out or the hips sagging.", "מרפקים שנפתחים לצדדים או אגן שצונח."),
    easier: t("Stand more upright.", "לעמוד זקוף יותר."),
    harder: t("Walk the feet back toward the anchor (more lean).", "לצעוד אחורה לכיוון העוגן (יותר הטיה)."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [20, 4], strapTo: "hands",
      a: { hip: [104, 74], torso: 30, footN: [80, STAND], footF: [76, STAND], handN: [154, 25], handF: [152, 27] },
      b: { hip: [110, 79], torso: 40, footN: [80, STAND], footF: [76, STAND], handN: [140, 36], handF: [138, 38] },
    },
  },
  "torso-rotation": {
    name: t("Torso rotation", "סיבוב גו"),
    area: "core",
    target: t("Obliques, deep core, upper back", "שרירי בטן אלכסוניים, ליבה עמוקה, גב עליון"),
    setup: t("Straps short. Face the anchor, palms together, arms straight, lean back a little.", "רצועות קצרות. פנים לעוגן, כפות ידיים צמודות, ידיים ישרות, נשענים מעט לאחור."),
    steps: [
      t("Hold both handles together in front of the chest with straight arms.", "אוחזים בשתי הידיות יחד מול החזה בידיים ישרות."),
      t("Rotate the chest and arms to one side; the feet and hips stay still.", "מסובבים את החזה והידיים לצד אחד; כפות הרגליים והאגן לא זזים."),
      t("Pull back to the centre with the core and switch sides.", "חוזרים למרכז בעבודת ליבה ומחליפים צד."),
    ],
    cue: t("Arms stay straight; the turn comes from the trunk.", "הידיים נשארות ישרות; הסיבוב בא מהגו."),
    mistake: t("Bending the arms to pull instead of rotating.", "לכופף ידיים ולמשוך במקום לסובב."),
    easier: t("Stand more upright.", "לעמוד זקוף יותר."),
    harder: t("Lean back more; slow 3 s turn.", "יותר הטיה לאחור; סיבוב איטי של 3 שניות."),
    alternating: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [86, 74], torso: -20, footN: [112, STAND], footF: [108, STAND], handN: [108, 26], handF: [106, 27] },
      b: { hip: [86, 74], torso: -14, footN: [112, STAND], footF: [108, STAND], handN: [110, 24], handF: [102, 42] },
    },
  },
  plank: {
    name: t("Plank, feet in the straps", "פלאנק, רגליים ברצועות"),
    area: "core",
    target: t("Deep core, shoulders", "ליבה עמוקה, כתפיים"),
    setup: t("Straps at mid-calf height. Feet in the cradles, forearms on the floor under the shoulders.", "רצועות בגובה אמצע השוק. כפות רגליים בעריסות, אמות על הרצפה מתחת לכתפיים."),
    steps: [
      t("Lift the knees so the body is a straight line.", "מרימים ברכיים כך שהגוף בקו ישר."),
      t("Hold and breathe; the straps must not swing.", "מחזיקים ונושמים; הרצועות לא מתנדנדות."),
    ],
    cue: t("Belly button in, glutes tight.", "טבור פנימה, ישבן מכווץ."),
    mistake: t("Hips too high or sagging.", "אגן גבוה מדי או צונח."),
    easier: t("Feet on the floor.", "רגליים על הרצפה."),
    harder: t("On the hands instead of the forearms.", "על כפות הידיים במקום האמות."),
    hold: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [30, 4], strapTo: "feet",
      a: { hip: [92, 99], torso: 90, footN: [39, 99], footF: [38, 99], handN: [146, 119], handF: [144, 119], toeN: 0, toeF: 0 },
    },
  },
  "knee-tuck": {
    name: t("Knee tuck", "משיכת ברכיים לחזה"),
    area: "core",
    target: t("Abs, hip flexors, shoulders", "בטן, כופפי ירך, כתפיים"),
    setup: t("Straps at mid-calf height. Feet in the cradles, hands on the floor (high plank).", "רצועות בגובה אמצע השוק. כפות רגליים בעריסות, ידיים על הרצפה (פלאנק גבוה)."),
    steps: [
      t("Start in a straight high plank, hands under the shoulders.", "מתחילים בפלאנק גבוה וישר, ידיים מתחת לכתפיים."),
      t("Pull both knees toward the chest.", "מושכים את שתי הברכיים לחזה."),
      t("Straighten back to the plank slowly.", "חוזרים לאט לפלאנק ישר."),
    ],
    cue: t("Shoulders stay over the hands.", "הכתפיים נשארות מעל הידיים."),
    mistake: t("Rushing so the straps swing.", "לעשות מהר כך שהרצועות מתנדנדות."),
    easier: t("Plank hold only.", "רק להחזיק פלאנק."),
    harder: t("Pike: lift the hips high instead of bending the knees.", "פייק: להרים אגן גבוה במקום לכופף ברכיים."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [40, 4], strapTo: "feet",
      a: { hip: [104, 88], torso: 81, footN: [54, 96], footF: [52, 96], handN: [142, 119], handF: [140, 119], toeN: 0, toeF: 0 },
      b: { hip: [106, 74], torso: 104, footN: [84, 94], footF: [82, 94], handN: [142, 119], handF: [140, 119], toeN: 10, toeF: 10 },
    },
  },
  situp: {
    name: t("Assisted sit-up (holding the straps)", "כפיפות בטן בעזרת הרצועה"),
    area: "core",
    target: t("Abs, hip flexors", "שרירי הבטן, כופפי ירך"),
    setup: t("Straps mid-length. Lie on your back with the feet toward the anchor, knees bent, feet flat; hold the handles with straight arms.", "רצועות באורך בינוני. שוכבים על הגב עם הרגליים לכיוון העוגן, ברכיים כפופות וכפות רגליים על הרצפה; אוחזים בידיות בידיים ישרות."),
    steps: [
      t("Start lying down, shoulders on the floor, light tension in the straps.", "מתחילים בשכיבה, כתפיים על הרצפה, מתח קל ברצועות."),
      t("Curl up: chin to chest, then the back peels off the floor until you sit up. The straps help only as much as needed.", "עולים בגלגול: סנטר לחזה, ואז הגב מתקלף מהרצפה עד ישיבה. הרצועות עוזרות רק כמה שצריך."),
      t("Lower slowly, vertebra by vertebra, back to the floor.", "יורדים לאט, חוליה אחרי חוליה, חזרה לרצפה."),
    ],
    cue: t("The abs do the work; the arms only guide.", "הבטן עושה את העבודה; הידיים רק מכוונות."),
    mistake: t("Yanking up with the arms or pulling on the neck.", "לקפוץ למעלה בכוח הידיים או למשוך את הצוואר."),
    easier: t("Move closer to the anchor for more help from the straps.", "להתקרב לעוגן כדי לקבל יותר עזרה מהרצועות."),
    harder: t("Less help from the arms; 3 s on the way down.", "פחות עזרה מהידיים; 3 שניות בירידה."),
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [190, 4], strapTo: "hands",
      a: { hip: [80, 113], torso: -88, head: -90, footN: [118, 119], footF: [116, 119], handN: [74, 90], handF: [72, 91], toeN: 90, toeF: 90 },
      b: { hip: [80, 113], torso: -30, footN: [118, 119], footF: [116, 119], handN: [93, 63], handF: [91, 64], toeN: 90, toeF: 90 },
    },
  },
  "side-plank": {
    name: t("Side plank, feet in the straps", "פלאנק צד, רגליים ברצועות"),
    area: "core",
    target: t("Side core, glute medius (hip stability when running)", "ליבה צידית, ישבן אמצעי (יציבות אגן בריצה)"),
    setup: t("Straps at mid-calf height. Lie on your side, feet stacked in the cradles, elbow under the shoulder.", "רצועות בגובה אמצע השוק. שוכבים על הצד, כפות רגליים אחת על השנייה בעריסות, מרפק מתחת לכתף."),
    steps: [
      t("Lift the hips so the body is straight from head to feet.", "מרימים אגן כך שהגוף ישר מהראש לרגליים."),
      t("Top arm up to the ceiling. Hold and breathe.", "יד עליונה לתקרה. מחזיקים ונושמים."),
    ],
    cue: t("Push the floor away with the forearm; hips forward.", "דוחפים את הרצפה עם האמה; אגן קדימה."),
    mistake: t("Hips dropping or rolling backward.", "אגן שצונח או מתגלגל אחורה."),
    easier: t("Feet on the floor, or bottom knee down.", "רגליים על הרצפה, או ברך תחתונה על הרצפה."),
    harder: t("Slow hip dips: lower 5 cm, lift.", "הורדות אגן איטיות: 5 ס\"מ למטה ולמעלה."),
    perSide: true,
    switchSec: 15,
    hold: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [30, 4], strapTo: "feet",
      a: { hip: [92, 104], torso: 80, head: 80, footN: [39, 107], footF: [39, 103], handN: [146, 119], handF: [130, 60], toeN: 0, toeF: 0 },
    },
  },
  "mountain-climber": {
    name: t("Mountain climber, feet in the straps", "מטפס הרים, רגליים ברצועות"),
    area: "core",
    target: t("Abs, hip flexors, shoulders, running knee drive", "בטן, כופפי ירך, כתפיים, הנפת ברך בריצה"),
    setup: t("Straps at mid-calf height. Feet in the cradles, hands on the floor (high plank).", "רצועות בגובה אמצע השוק. כפות רגליים בעריסות, ידיים על הרצפה (פלאנק גבוה)."),
    steps: [
      t("Start in a straight high plank.", "מתחילים בפלאנק גבוה וישר."),
      t("Pull one knee toward the chest, then switch legs.", "מושכים ברך אחת לחזה ומחליפים רגל."),
      t("Keep a steady rhythm; the hips stay level.", "קצב קבוע; האגן נשאר בגובה אחיד."),
    ],
    cue: t("Shoulders over the hands, belly tight.", "כתפיים מעל הידיים, בטן מכווצת."),
    mistake: t("Hips bouncing up and down.", "אגן שקופץ למעלה ולמטה."),
    easier: t("Slow, one knee at a time with a pause.", "לאט, ברך אחת בכל פעם עם עצירה."),
    harder: t("Faster, without the straps swinging.", "מהר יותר, בלי שהרצועות מתנדנדות."),
    alternating: true,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [40, 4], strapTo: "feet",
      a: { hip: [104, 88], torso: 81, footN: [54, 96], footF: [52, 96], handN: [142, 119], handF: [140, 119], toeN: 0, toeF: 0 },
      b: { hip: [105, 86], torso: 84, footN: [80, 102], footF: [52, 96], handN: [142, 119], handF: [140, 119], toeN: 20, toeF: 0 },
    },
  },
  pike: {
    name: t("Pike", "פייק (הרמת אגן)"),
    area: "core",
    target: t("Abs, shoulders", "בטן, כתפיים"),
    setup: t("Straps at mid-calf height. Feet in the cradles, hands on the floor (high plank).", "רצועות בגובה אמצע השוק. כפות רגליים בעריסות, ידיים על הרצפה (פלאנק גבוה)."),
    steps: [
      t("Start in a straight high plank.", "מתחילים בפלאנק גבוה וישר."),
      t("Keep the legs straight and lift the hips high, like an upside-down V.", "ברגליים ישרות מרימים את האגן גבוה, כמו V הפוך."),
      t("Lower slowly back to the plank.", "יורדים לאט חזרה לפלאנק."),
    ],
    cue: t("Shoulders stay over the hands.", "הכתפיים נשארות מעל הידיים."),
    mistake: t("Bending the knees or dropping the hips past the plank.", "לכופף ברכיים או להוריד את האגן מתחת לקו הפלאנק."),
    easier: t("Knee tuck instead.", "משיכת ברכיים לחזה במקום."),
    harder: t("Pause 2 s at the top.", "עצירה של 2 שניות למעלה."),
    repSec: 5,
    rig: {
      kneeN: -1, kneeF: -1, elbowN: 1, elbowF: 1, anchor: [40, 4], strapTo: "feet",
      a: { hip: [104, 88], torso: 81, footN: [54, 96], footF: [52, 96], handN: [142, 119], handF: [140, 119], toeN: 0, toeF: 0 },
      b: { hip: [102, 58], torso: 140, head: 150, footN: [60, 88], footF: [58, 88], handN: [142, 119], handF: [140, 119], toeN: 20, toeF: 20 },
    },
  },
};

// ---------- sessions ----------

/** One line of a workout. No own dose = the workout's work time (shorter per side: `sideWork`); an own one is literally per side. */
export interface Item { ex: string; sec?: number; reps?: number }
/** The same limits for building a workout, the /trx link and the log. */
export const LIMITS = { items: 30, rounds: 20, minutes: 180 };
const of = (ids: string[]): Item[] => ids.map((ex) => ({ ex }));
const int = (v: unknown, lo: number, hi: number) => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : null);

/** Items from storage or the client: ids or items, order and repeats kept, unknown ones dropped. Holds take seconds only. */
export function parseItems(v: unknown): Item[] {
  return (Array.isArray(v) ? v : []).flatMap((x): Item[] => {
    const o = (typeof x === "string" ? { ex: x } : x ?? {}) as Record<string, unknown>;
    if (typeof o.ex !== "string" || !Object.hasOwn(TRX, o.ex)) return [];
    const reps = TRX[o.ex].hold ? null : int(o.reps, 1, 50), sec = int(o.sec, 10, 180);
    return [reps ? { ex: o.ex, reps } : sec ? { ex: o.ex, sec } : { ex: o.ex }];
  }).slice(0, LIMITS.items);
}
export const hasOwnDose = (items: Item[]) => items.some((x) => x.sec || x.reps);

export interface Session {
  id: "full" | "full-b" | "light" | "upper" | "custom";
  name: Text;
  /** Short name for buttons, chips and titles. */
  short: Text;
  sub: Text;
  items: Item[];
  rounds: number;
}

/**
 * Athlete's rules (29 Nov 2026): abs in every session (the knee tuck, "TRX crunch"),
 * and leg work in every session; the upper-body day keeps its legs light.
 * 30 Nov 2026: the strap-assisted sit-up too; from 1 Jan 2027 it's optional in own workouts.
 */

// Handles first, then the foot cradles: one change a round (1 Jan 2027).
export const SESSIONS: Session[] = [
  {
    id: "full",
    name: t("Full body A", "כל הגוף A"),
    short: t("Full body A", "כל הגוף A"),
    sub: t("Legs, upper body and core. Build weeks, alternating with B.", "רגליים, פלג גוף עליון וליבה. שבועות בנייה, לסירוגין עם B."),
    items: of(["squat", "row", "single-leg-squat", "chest-press", "y-fly", "situp", "bulgarian", "hamstring-curl", "plank", "knee-tuck", "side-plank"]),
    rounds: 3,
  },
  {
    id: "full-b",
    name: t("Full body B", "כל הגוף B"),
    short: t("Full body B", "כל הגוף B"),
    sub: t("Lunges, running drive, arms and rotation. Build weeks, alternating with A.", "לאנג'ים, דחיפת ריצה, ידיים וסיבובים. שבועות בנייה, לסירוגין עם A."),
    items: of(["lunge", "row", "sprinter-start", "triceps", "torso-rotation", "situp", "pike", "hamstring-curl", "mountain-climber", "side-plank", "knee-tuck"]),
    rounds: 3,
  },
  {
    id: "light",
    name: t("Light", "קל"),
    short: t("Light", "קל"),
    sub: t("Recovery, cutback and taper weeks.", "שבועות התאוששות, הורדה וטייפר."),
    items: of(["squat", "row", "chest-press", "situp", "hamstring-curl", "plank", "knee-tuck", "side-plank"]),
    rounds: 2,
  },
  {
    id: "upper",
    name: t("Upper body + core, light legs", "פלג גוף עליון + ליבה, רגליים קלות"),
    short: t("Upper + core", "עליון + ליבה"),
    sub: t("Legs light only: the day before a long run or with a leg niggle.", "רגליים בקלות בלבד: יום לפני ריצה ארוכה או עם כאב ברגל."),
    items: of(["squat", "row", "chest-press", "lunge", "triceps", "y-fly", "torso-rotation", "situp", "plank", "knee-tuck", "side-plank"]),
    rounds: 2,
  },
];

/** Upper body + core with its leg exercises left out, for a niggle (1 Jan 2027). */
export const noLegs = (s: Session): Session => ({
  ...s,
  name: t("Upper body + core, no legs", "פלג גוף עליון + ליבה, בלי רגליים"),
  sub: t("The squat and the lunge are left out because of the niggle you reported.", "בלי הסקוואט והלאנג', בגלל הכאב שדיווחת עליו."),
  items: s.items.filter((x) => TRX[x.ex].area !== "legs"),
});

export const sessionById = (id: string) => SESSIONS.find((s) => s.id === id);

/** The athlete's own workout from the exercise library. */
export function customSession(items: unknown, rounds = 2): Session {
  return {
    id: "custom",
    name: t("My workout", "האימון שלי"),
    short: t("My workout", "האימון שלי"),
    sub: t("Pick exercises from the library and set the order.", "בוחרים תרגילים מהספרייה וקובעים את הסדר."),
    items: parseItems(items),
    rounds,
  };
}

// ---------- timer timeline ----------

export interface Settings {
  rounds: number;
  work: number; // seconds per exercise (per side: `sideWork`)
  rest: number; // seconds between exercises
  roundRest: number; // seconds between rounds
}

export const DEFAULTS: Settings = { rounds: 3, work: 40, rest: 20, roundRest: 90 };
export const PREP = 10;
export const SWITCH = 8;
/** Per-side blocks are shorter so a round doesn't drag. */
export const sideWork = (work: number) => Math.max(20, work - 10);
/** Least time to move between the handles and the foot cradles, to join or split the cradles, or to get into the cradles at the start. */
export const REGRIP = 30;
/** A reps block waits for "Done"; this estimate serves only the progress bar and the workout's length. */
export const REP_SEC = 4;
/** A reps block counts at most this long as active time (a phone left on the floor). */
export const REPS_MAX_SEC = 300;

export type BlockKind = "prep" | "work" | "rest" | "switch" | "round-rest";

export interface Block {
  kind: BlockKind;
  sec: number; // an estimate when `reps` is set
  reps?: number;
  round: number; // 1-based
  item: number; // place in the workout's items (the next one's during prep/rest)
  ex: string; // exercise being done, or the next one during prep/rest
  side?: 1 | 2;
}

/** How the straps are held: handles, a cradle for each foot, or both cradles joined. */
const grip = (ex: string) => TRX[ex].rig.strapTo;
/** How long a block's clock runs: a reps block isn't timed, so it gets the most it can count. */
export const clockSec = (b: Block) => (b.reps ? REPS_MAX_SEC : b.sec);

export function timeline(s: Session, set: Settings): Block[] {
  const items = s.items;
  if (!items.length) return [];
  const out: Block[] = [{ kind: "prep", sec: grip(items[0].ex) !== "hands" ? REGRIP : PREP, round: 1, item: 0, ex: items[0].ex }];
  for (let round = 1; round <= set.rounds; round++) {
    items.forEach(({ ex, sec, reps }, item) => {
      const e = TRX[ex];
      const work = { kind: "work" as const, round, item, ex, ...(reps && { reps }), sec: reps ? reps * (e.repSec ?? REP_SEC) : sec ?? (e.perSide ? sideWork(set.work) : set.work) };
      if (e.perSide) out.push({ ...work, side: 1 }, { kind: "switch", sec: e.switchSec ?? SWITCH, round, item, ex, side: 2 }, { ...work, side: 2 });
      else out.push(work);
      const next = items[item + 1];
      if (next) out.push({ kind: "rest", sec: grip(next.ex) === grip(ex) ? set.rest : Math.max(set.rest, REGRIP), round, item: item + 1, ex: next.ex });
      else if (round < set.rounds) out.push({ kind: "round-rest", sec: set.roundRest, round: round + 1, item: 0, ex: items[0].ex });
    });
  }
  return out;
}

export const totalSec = (blocks: Block[]) => blocks.reduce((a, b) => a + b.sec, 0);

// ---------- what to do this week ----------

export interface Advice {
  session: Session["id"] | null;
  perWeek: number;
  rounds: number;
  why: Text;
}

const phaseOf = (date: string) => TLV_OUTLINE.find((w) => w.weekStart === weekStart(date))?.phase;

/** Leg exercises × rounds; both sides count once, a repeated exercise counts each time. */
export const legSets = (items: Item[], rounds: number) => items.filter((x) => TRX[x.ex].area === "legs").length * rounds;

/** The most leg sets the coaches recommend on a date (1 Jan 2027); null when there should be no strength at all. `hardSoon`: a hard run tomorrow or the day after. */
export function legLimit(date: string, hardSoon: boolean): { max: number; why: Text } | null {
  if (!adviceFor(date).session) return null;
  if (hardSoon) return { max: 4, why: t("Up to 4 is recommended: there's a hard run in the next two days.", "מומלץ עד 4, כי יש ריצה קשה ביומיים הקרובים.") };
  if (["Cutback", "Taper"].includes(phaseOf(date)?.en ?? "")) return { max: 6, why: t("In a cutback or taper week, up to 6 is recommended.", "בשבוע הורדה או טייפר מומלץ עד 6.") };
  return { max: 12, why: t("Up to 12 is recommended.", "מומלץ עד 12.") };
}

const NO_MORE_ROUNDS_FROM = "2027-02-01";
/**
 * From 1 Feb 2027 until the marathon no rounds are added: the most to do of a workout, null outside that time.
 * `usual`: its recommended rounds. An own workout may keep what was finished of it in the last 3 weeks.
 */
export function roundsCap(date: string, s: Session, usual: number, logs: LoggedTrx[], lang: Lang): number | null {
  if (date < NO_MORE_ROUNDS_FROM || date > RACES[1].date) return null;
  if (s.id !== "custom") return usual;
  const name = pick(lang, s.name);
  return Math.max(3, ...logs.filter((l) => l.session === "custom" && !l.stopped && diffDays(date, l.date) <= 21 && logName(l, lang) === name).map((l) => l.rounds));
}

/** Suggested TRX dose for a date, from the Tel Aviv outline phase. */
export function adviceFor(date: string): Advice {
  const race = RACES.find((r) => {
    const d = diffDays(r.date, date);
    return d >= 0 && d < 10;
  });
  if (race) return { session: null, perWeek: 0, rounds: 0, why: t("Last 10 days before a race: no strength work.", "10 הימים האחרונים לפני מרוץ: בלי חיזוקים.") };
  const week = phaseOf(date);
  const phase = week?.en ?? "";
  if (phase === "Recovery") return { session: "light", perWeek: 2, rounds: 2, why: t("Recovery after Haifa: light, finish fresh.", "התאוששות אחרי חיפה: קל, לסיים רענן.") };
  if (phase === "Cutback" || phase === "Taper") return { session: "light", perWeek: 1, rounds: 2, why: t(`${phase} week: once, light.`, `שבוע ${week!.he}: פעם אחת, קל.`) };
  if (phase === "Race") return { session: null, perWeek: 0, rounds: 0, why: t("Race week: rest.", "שבוע המרוץ: מנוחה.") };
  if (phase === "Return") return { session: "full", perWeek: 2, rounds: 2, why: t("Back to training: full body, 2 rounds.", "חזרה לאימונים: כל הגוף, 2 סבבים.") };
  if (week) return { session: "full", perWeek: 2, rounds: 3, why: t(`${week.en} week: Tuesday full body (A and B alternate by week), Thursday upper body + core, 1 round.`, `שבוע ${week.he}: ביום ג' כל הגוף (A ו-B לסירוגין לפי שבוע), ביום ה' עליון + ליבה, סבב אחד.`) };
  return { session: "full", perWeek: 2, rounds: 2, why: t("Twice a week after easy runs.", "פעמיים בשבוע אחרי ריצות קלות.") };
}

// ---------- TRX for a planned strength session (alternative 27 Nov 2026; the default from 18 Dec 2026) ----------

export interface TrxAlt {
  session: Session["id"];
  rounds: number;
}

/**
 * The TRX workout for a planned strength session (same day, same dose class):
 * A (bodyweight) -> light, C (core & hips, legs light only) -> upper body + core with light legs,
 * B (dumbbells) -> full body A or B, alternating by week (2 rounds in cutback / taper weeks).
 * 18 Dec 2026 (athlete): TRX is the default, and C gets 1 round (~12 min) so Thursday stays light.
 */
export function trxAlternative(x: Pick<Extra, "kind" | "id" | "date" | "rounds">): TrxAlt | null {
  if (x.kind !== "strength") return null;
  if (x.id === "C") return { session: "upper", rounds: 1 };
  if (x.id === "A" || x.id === "A1") return { session: "light", rounds: x.id === "A1" ? 1 : 2 };
  const a = adviceFor(x.date);
  return { session: fullFor(x.date), rounds: a.session === "light" ? 2 : a.rounds || 3 };
}

/** Full body A and B alternate by week, counted from the start of the Tel Aviv build (7 Dec 2026). */
export function fullFor(date: string): "full" | "full-b" {
  const weeks = Math.floor(diffDays(weekStart(date), "2026-12-07") / 7);
  return ((weeks % 2) + 2) % 2 === 0 ? "full" : "full-b";
}

export const trxHref = (date: string, alt: TrxAlt) => `/trx?s=${alt.session}&r=${alt.rounds}&d=${date}`;

// ---------- log + progression ----------

export const WORK_STEPS = [30, 35, 40, 45, 50] as const;
const SESSION_IDS = new Set(["full", "full-b", "light", "upper", "custom"]);

export const STOP_REASONS = ["time", "tired", "pain"] as const;
export type StopReason = (typeof STOP_REASONS)[number];
export const STOP_REASON_LABEL: Record<StopReason, Text> = {
  time: t("Time", "זמן"),
  tired: t("Tired", "עייפות"),
  pain: t("Pain", "כאב"),
};

/** A workout ended early (18 Dec 2026): how far it got. `minutes` on the log is then the time actually done. */
export interface TrxStop {
  pct: number; // share of the work time done, 1-99
  round: number; // the round it stopped in
  plannedMinutes: number;
  reason: StopReason | null;
}

export interface LoggedTrx {
  id?: number; date: string; session: string; exercises: number; rounds: number; work: number; rest: number; minutes: number; rpe: number | null;
  startLocal?: string | null; exIds?: string[] | null; garminId?: string | null; stravaId?: string | null;
  stopped?: TrxStop | null;
  /** An own workout as it was done, so the log stays right after it's edited or deleted. */
  workout?: { name: string; items: Item[] } | null;
}

/** How far a workout got when stopped at block `i` with `leftMs` left on its clock. `activeMs`: the time really spent (else estimated). */
export function progressAt(blocks: Block[], i: number, leftMs: number, activeMs?: number): { pct: number; round: number; minutes: number; plannedMinutes: number } {
  const totalWork = blocks.reduce((a, b) => a + (b.kind === "work" ? b.sec : 0), 0);
  const cur = blocks[i];
  const inCur = cur ? Math.max(0, Math.min(cur.sec, clockSec(cur) - leftMs / 1000)) : 0;
  const before = blocks.slice(0, i);
  const work = before.reduce((a, b) => a + (b.kind === "work" ? b.sec : 0), 0) + (cur?.kind === "work" ? inCur : 0);
  const elapsed = before.reduce((a, b) => a + b.sec, 0) + inCur;
  // The round of the last work done (a round rest already belongs to the next round).
  const lastWork = cur?.kind === "work" ? cur : [...before].reverse().find((b) => b.kind === "work");
  const raw = totalWork ? (work / totalWork) * 100 : 0;
  return {
    pct: work <= 0 ? 0 : Math.min(99, Math.max(1, Math.round(raw))),
    round: lastWork?.round ?? 1,
    minutes: logMinutes(activeMs ?? elapsed * 1000),
    plannedMinutes: Math.max(1, Math.round(totalSec(blocks) / 60)),
  };
}

/** Minutes for the log, inside its limits. */
export const logMinutes = (ms: number) => Math.min(LIMITS.minutes, Math.max(1, Math.round(ms / 60_000)));

/** Validates a finished-workout payload from the client. Dates can't be in the future or more than 2 weeks back. */
export function parseTrxLog(input: unknown, today: string): { log: LoggedTrx; markStrength: boolean } | null {
  if (!input || typeof input !== "object") return null;
  const o = input as Record<string, unknown>;
  const date = typeof o.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && !Number.isNaN(Date.parse(o.date)) ? o.date : null;
  if (!date || date > today || diffDays(today, date) > 14) return null;
  const session = typeof o.session === "string" && SESSION_IDS.has(o.session) ? o.session : null;
  const exercises = int(o.exercises, 1, LIMITS.items), rounds = int(o.rounds, 1, LIMITS.rounds), work = int(o.work, 10, 120), rest = int(o.rest, 0, 120), minutes = int(o.minutes, 1, LIMITS.minutes);
  const rpe = o.rpe == null ? null : int(o.rpe, 1, 10);
  if (!session || !exercises || !rounds || !work || rest == null || !minutes || (o.rpe != null && rpe == null)) return null;
  const log: LoggedTrx = { date, session, exercises, rounds, work, rest, minutes, rpe };
  // Optional: when it started and what was done (used when sending it to Garmin / Strava).
  const start = parseStartLocal(o.startLocal, today);
  if (start && start.slice(0, 10) === date) log.startLocal = start;
  const ids = parseItems(o.exIds).map((x) => x.ex);
  if (ids.length) log.exIds = ids;
  const w = (o.workout ?? {}) as Record<string, unknown>;
  const items = parseItems(w.items);
  if (session === "custom" && items.length) log.workout = { name: typeof w.name === "string" ? w.name.trim().slice(0, 40) : "", items };
  // Stopped early: how far it got (an invalid description rejects the whole log, so it isn't saved as complete).
  if (o.stopped != null) {
    const st = (typeof o.stopped === "object" ? o.stopped : {}) as Record<string, unknown>;
    const pct = int(st.pct, 1, 99), round = int(st.round, 1, rounds), plannedMinutes = int(st.plannedMinutes, 1, LIMITS.minutes);
    const reason = st.reason == null ? null : (STOP_REASONS as readonly unknown[]).includes(st.reason) ? (st.reason as StopReason) : undefined;
    if (!pct || !round || !plannedMinutes || reason === undefined) return null;
    log.stopped = { pct, round, plannedMinutes, reason };
  }
  return { log, markStrength: o.markStrength === true };
}

export interface Suggestion { work: number; dir: "up" | "down"; why: Text }

/**
 * Suggest a new work time from the last rated workouts (newest first, last 3 weeks):
 * two easy ones (RPE <= 5) in a row at the current time -> one step up, but only in a building phase;
 * a very hard one (RPE >= 8) -> one step down, any phase. Workouts with reps or own times say nothing about it.
 */
export function suggestWork(logs: LoggedTrx[], currentWork: number, today: string): Suggestion | null {
  const rated = logs.filter((l) => l.rpe != null && diffDays(today, l.date) <= 21 && !hasOwnDose(l.workout?.items ?? []));
  const i = WORK_STEPS.indexOf(currentWork as (typeof WORK_STEPS)[number]);
  if (!rated.length || i < 0) return null;
  const last = rated[0];
  if (last.rpe! >= 8 && i > 0) {
    return { work: WORK_STEPS[i - 1], dir: "down", why: t(`Last workout felt very hard (${last.rpe}/10): go a step easier.`, `האימון האחרון הרגיש קשה מאוד (${last.rpe}/10): צעד אחד אחורה.`) };
  }
  const building = adviceFor(today).session === "full";
  // A workout stopped early says nothing about the work time being easy (it still counts above when it was very hard).
  const easy = rated.slice(0, 2);
  if (easy.some((l) => l.stopped)) return null;
  if (building && easy.length === 2 && easy.every((l) => l.rpe! <= 5 && l.work === currentWork) && i < WORK_STEPS.length - 1) {
    return { work: WORK_STEPS[i + 1], dir: "up", why: t(`Your last 2 workouts at ${currentWork} s felt easy: ready for ${WORK_STEPS[i + 1]} s.`, `2 האימונים האחרונים ב-${currentWork} שנ' הרגישו קלים: אפשר לעלות ל-${WORK_STEPS[i + 1]} שנ'.`) };
  }
  return null;
}

// ---------- sending a workout to Garmin / Strava (when the watch wasn't started) ----------

/** "YYYY-MM-DDTHH:MM[:SS]" local time, not in the future (1 min grace) and at most 14 days back. Returns "YYYY-MM-DDTHH:MM:SS". */
export function parseStartLocal(v: unknown, today: string, nowLocal?: string): string | null {
  if (typeof v !== "string") return null;
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v);
  if (!m) return null;
  const [, d, hh, mm, ss = "00"] = m;
  if (Number.isNaN(Date.parse(d)) || +hh > 23 || +mm > 59 || +ss > 59) return null;
  if (d > today || diffDays(today, d) > 14) return null;
  const out = `${d}T${hh}:${mm}:${ss}`;
  if (nowLocal && out > nowLocal) return null;
  return out;
}

const sessionOf = (l: LoggedTrx) => SESSIONS.find((x) => x.id === l.session) ?? customSession([]);
/** A logged workout's name: an own workout keeps the name it had then. */
export const logName = (l: LoggedTrx, lang: Lang) => l.workout?.name || pick(lang, sessionOf(l).name);

/** "8 reps" / "8 reps each side" / "45 s hold"; empty for the workout's own default. */
export function itemDose({ ex, sec, reps }: Item, lang: Lang): string {
  if (!sec && !reps) return "";
  const he = lang === "he", e = TRX[ex];
  const n = reps ? (he ? (reps === 1 ? "חזרה אחת" : `${reps} חזרות`) : `${reps} rep${reps === 1 ? "" : "s"}`) : `${sec} ${he ? "שנ'" : "s"}`;
  return n + (e.perSide || (reps && e.alternating) ? (he ? " לכל צד" : " each side") : e.hold ? (he ? " החזקה" : " hold") : "");
}

/** "14 of 39", or just the minutes when it took longer than planned. */
export const minutesOf = (minutes: number, planned: number, lang: Lang) => (minutes > planned ? `${minutes}` : lang === "he" ? `${minutes} מתוך ${planned}` : `${minutes} of ${planned}`);

export interface ActivityDraft { name: string; description: string; startLocal: string; durationSec: number }

/** What gets created on Garmin / Strava for a logged TRX workout. */
export function trxActivity(l: LoggedTrx, startLocal: string, lang: Lang): ActivityDraft {
  const he = lang === "he";
  const name = `TRX · ${logName(l, lang)}`;
  const items = l.workout?.items ?? parseItems(l.exIds);
  const lines = [
    (he ? `${l.rounds} סבבים × ${l.exercises} תרגילים` : `${l.rounds} rounds × ${l.exercises} exercises`)
      + (hasOwnDose(items) ? "" : he ? ` · ${l.work} שנ' עבודה / ${l.rest} שנ' מנוחה` : ` · ${l.work}s work / ${l.rest}s rest`),
  ];
  if (l.stopped) {
    lines.push(he
      ? `נעצר מוקדם: כ-${l.stopped.pct}% מהאימון (סבב ${l.stopped.round} מתוך ${l.rounds})${l.stopped.reason ? ` · ${STOP_REASON_LABEL[l.stopped.reason].he}` : ""}`
      : `Stopped early: about ${l.stopped.pct}% of the workout (round ${l.stopped.round} of ${l.rounds})${l.stopped.reason ? ` · ${STOP_REASON_LABEL[l.stopped.reason].en.toLowerCase()}` : ""}`);
  }
  if (l.rpe) lines.push(`RPE ${l.rpe}/10`);
  if (items.length) lines.push(items.map((x) => [pick(lang, TRX[x.ex].name), itemDose(x, lang)].filter(Boolean).join(" ")).join(" · "));
  lines.push(he ? "נרשם ממאמן המרתון (בלי שעון)" : "Logged from Marathon Coach (no watch)");
  return { name, description: lines.join("\n"), startLocal, durationSec: l.minutes * 60 };
}

/** One line for the day card: what the logged workout was (or how far it got). */
export function trxLogSummary(l: LoggedTrx, lang: Lang): string {
  const he = lang === "he";
  const parts = l.stopped
    ? [he
      ? `נעצר אחרי ${minutesOf(l.minutes, l.stopped.plannedMinutes, lang)} דק' (סבב ${l.stopped.round}/${l.rounds})`
      : `Stopped after ${minutesOf(l.minutes, l.stopped.plannedMinutes, lang)} min (round ${l.stopped.round}/${l.rounds})`]
    : [`TRX · ${l.workout?.name || pick(lang, sessionOf(l).short)} · ${l.minutes} ${he ? "דק'" : "min"}`];
  if (l.rpe) parts.push(he ? `מאמץ ${l.rpe}/10` : `effort ${l.rpe}/10`);
  if (l.stopped?.reason) parts.push(pick(lang, STOP_REASON_LABEL[l.stopped.reason]));
  return parts.join(" · ");
}
