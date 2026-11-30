/**
 * Coach's form cues for every TRX exercise, body part by body part
 * (feet, knees, pelvis, core, back, shoulders, arms, head, breathing).
 * Shown with each exercise in the library and, folded, in the timer.
 */
import type { Text } from "./types";

const t = (en: string, he: string): Text => ({ en, he });

export type Part = "feet" | "knees" | "pelvis" | "core" | "back" | "shoulders" | "arms" | "head" | "breath";

export const PART: Record<Part, Text> = {
  feet: t("Feet", "כפות רגליים"),
  knees: t("Knees", "ברכיים"),
  pelvis: t("Pelvis", "אגן"),
  core: t("Core", "ליבה"),
  back: t("Back", "גב"),
  shoulders: t("Shoulders", "כתפיים"),
  arms: t("Arms", "ידיים"),
  head: t("Head & neck", "ראש וצוואר"),
  breath: t("Breathing", "נשימה"),
};

export interface FormCue { part: Part; cue: Text }
const c = (part: Part, en: string, he: string): FormCue => ({ part, cue: t(en, he) });

/** Shared cues, reused where the position is the same. */
const STRAPS_TAUT = c("arms", "Keep tension in the straps the whole time; they never go slack.", "מתח קבוע ברצועות לאורך כל התנועה; הן אף פעם לא רפויות.");
const SHOULDERS_DOWN = c("shoulders", "Shoulders down and back, away from the ears; chest open.", "כתפיים למטה ואחורה, רחוק מהאוזניים; חזה פתוח.");
const NECK_LONG = c("head", "Long neck, eyes forward; the head stays in line with the spine.", "צוואר ארוך, מבט קדימה; הראש בקו אחד עם עמוד השדרה.");
const PLANK_LINE = c("pelvis", "Pelvis level with the shoulders: no sagging, no piking. Squeeze the glutes.", "אגן בגובה הכתפיים: לא צונח ולא מתרומם. ישבן מכווץ.");
const BELLY_IN = c("core", "Brace as if about to be poked in the belly; ribs drawn down, no arch in the lower back.", "לכווץ את הבטן כאילו עומדים לקבל מכה; צלעות נמשכות למטה, בלי קשת בגב התחתון.");
const HANDS_UNDER = c("shoulders", "Hands (or elbows) right under the shoulders; push the floor away so the upper back doesn't sink.", "ידיים (או מרפקים) בדיוק מתחת לכתפיים; לדחוף את הרצפה כדי שהגב העליון לא ישקע.");
const FEET_CRADLES = c("feet", "Feet hip-width in the cradles, toes pointing down, ankles relaxed.", "כפות רגליים ברוחב האגן בעריסות, אצבעות כלפי מטה, קרסוליים רפויים.");

export const FORM: Record<string, FormCue[]> = {
  squat: [
    c("feet", "Hip- to shoulder-width, toes turned out 10-15°. Whole foot on the floor; the heels never lift.", "ברוחב האגן עד הכתפיים, אצבעות פתוחות 10 עד 15 מעלות. כל כף הרגל על הרצפה; העקבים לא מתרוממים."),
    c("knees", "Knees track over the 2nd-3rd toe; push them slightly out on the way up.", "הברכיים בכיוון האצבע השנייה-שלישית; לדחוף אותן מעט החוצה בעלייה."),
    c("pelvis", "Hips go back first, like sitting on a chair; stop where the lower back starts to round.", "האגן הולך אחורה קודם, כמו התיישבות על כיסא; לעצור לפני שהגב התחתון מתעגל."),
    c("back", "Chest up, back long and neutral; it may lean forward a little, but doesn't round.", "חזה למעלה, גב ארוך וניטרלי; מותר להיטות מעט קדימה, לא להתעגל."),
    SHOULDERS_DOWN,
    c("breath", "Breathe in on the way down, out as you stand up.", "שאיפה בירידה, נשיפה בעלייה."),
  ],
  bulgarian: [
    c("feet", "Front foot far enough ahead that the front shin stays roughly vertical at the bottom; weight in the front heel.", "הרגל הקדמית רחוקה מספיק כך שהשוק הקדמית כמעט אנכית למטה; המשקל בעקב הקדמי."),
    c("knees", "Front knee over the 2nd toe, never collapsing in; the back knee drops straight down.", "הברך הקדמית מעל האצבע השנייה, לא קורסת פנימה; הברך האחורית יורדת ישר למטה."),
    c("pelvis", "Hips square to the front and level; don't let the back-leg hip rotate open.", "האגן ישר קדימה ומאוזן; לא לתת לצד של הרגל האחורית להיפתח."),
    c("back", "Tall torso with a slight forward lean; don't fold over the front thigh.", "גו זקוף עם הטיה קלה קדימה; לא להתקפל מעל הירך הקדמית."),
    c("core", "Belly tight so the strap doesn't swing you sideways.", "בטן מכווצת כדי שהרצועה לא תטלטל אותך הצידה."),
    c("breath", "In on the way down, out as you drive up.", "שאיפה בירידה, נשיפה בדחיפה למעלה."),
  ],
  "hamstring-curl": [
    c("feet", "Heels in the cradles, toes pulled up toward the shins (flexed feet).", "עקבים בעריסות, אצבעות משוכות לכיוון השוק (כף רגל מכופפת)."),
    PLANK_LINE,
    c("knees", "Knees stay hip-width and point to the ceiling as you curl.", "הברכיים ברוחב האגן ומכוונות לתקרה בזמן הכפיפה."),
    c("arms", "Arms on the floor alongside the body, palms down, pressing lightly for balance.", "ידיים על הרצפה לצד הגוף, כפות למטה, לוחצות קלות לאיזון."),
    c("shoulders", "Weight on the shoulder blades, not the neck.", "המשקל על השכמות, לא על הצוואר."),
    c("breath", "Out as you pull the heels in, in as you straighten.", "נשיפה במשיכת העקבים, שאיפה ביישור."),
  ],
  "single-leg-squat": [
    c("feet", "Standing foot flat, weight between the heel and the ball of the foot; grip the floor with the toes.", "כף רגל עומדת שטוחה, המשקל בין העקב לכרית; האצבעות 'אוחזות' ברצפה."),
    c("knees", "Standing knee over the 2nd toe; any wobble inward means stop higher.", "הברך העומדת מעל האצבע השנייה; אם היא בורחת פנימה, לעצור גבוה יותר."),
    c("pelvis", "Pelvis level: don't let the free-leg hip drop.", "אגן מאוזן: לא לתת לצד של הרגל החופשית לצנוח."),
    c("back", "Long back, lean forward from the hips as you sit back.", "גב ארוך, הטיה קדימה מהאגן כשיושבים אחורה."),
    STRAPS_TAUT,
    c("breath", "In on the way down, out on the way up.", "שאיפה בירידה, נשיפה בעלייה."),
  ],
  lunge: [
    c("feet", "Step forward into a long stride, feet hip-width apart (on two rails, not a tightrope).", "צעד ארוך קדימה, כפות רגליים ברוחב האגן (על שתי מסילות, לא על חבל)."),
    c("knees", "Both knees bend to about 90°; the front knee over the ankle, the back knee just above the floor.", "שתי הברכיים מתכופפות לכ-90 מעלות; הברך הקדמית מעל הקרסול, האחורית ממש מעל הרצפה."),
    c("pelvis", "Pelvis drops straight down, square to the front.", "האגן יורד ישר למטה, פונה קדימה."),
    c("back", "Upright torso; the straps help you stay tall.", "גו זקוף; הרצועות עוזרות להישאר גבוה."),
    c("arms", "Handles at the chest, elbows close; use them for balance only.", "ידיות בגובה החזה, מרפקים צמודים; רק לאיזון."),
    c("breath", "In as you step and lower, out as you push back.", "שאיפה בצעד וירידה, נשיפה בדחיפה חזרה."),
  ],
  "sprinter-start": [
    c("feet", "Stance foot planted under the hip, on the ball of the foot as you drive.", "כף הרגל העומדת מתחת לאגן, על הכרית בזמן הדחיפה."),
    c("knees", "Drive the free knee up to hip height, in a straight line forward.", "להניע את הברך החופשית לגובה האגן, בקו ישר קדימה."),
    c("pelvis", "Full hip extension on the standing leg: squeeze the glute at the top.", "יישור מלא של האגן ברגל העומדת: לכווץ את הישבן למעלה."),
    c("back", "One straight line from the head to the standing heel, leaning into the straps like a sprinter's start.", "קו ישר מהראש לעקב העומד, נשענים לתוך הרצועות כמו בזינוק של אצן."),
    BELLY_IN,
    c("breath", "Sharp breath out on each drive.", "נשיפה חדה בכל דחיפה."),
  ],
  row: [
    c("feet", "Feet together or hip-width, heels on the floor, toes up.", "כפות רגליים צמודות או ברוחב האגן, עקבים על הרצפה, אצבעות למעלה."),
    PLANK_LINE,
    c("shoulders", "Start the pull by drawing the shoulder blades back and down, then bend the elbows.", "להתחיל את המשיכה בקירוב השכמות אחורה ולמטה, ורק אז לכופף מרפקים."),
    c("arms", "Elbows close to the ribs, wrists straight, thumbs up at the top.", "מרפקים צמודים לצלעות, שורש כף יד ישר, אגודלים למעלה בסוף."),
    NECK_LONG,
    c("breath", "Out as you pull, in as you lower.", "נשיפה במשיכה, שאיפה בירידה."),
  ],
  "chest-press": [
    c("feet", "Staggered stance or feet together; the further back the feet, the harder.", "עמידה מדורגת או רגליים צמודות; ככל שהרגליים אחורה, קשה יותר."),
    PLANK_LINE,
    BELLY_IN,
    c("shoulders", "Shoulder blades slide together as you lower, apart as you press; never shrug.", "השכמות מתקרבות בירידה ומתרחקות בדחיפה; לא להרים כתפיים."),
    c("arms", "Elbows at about 45° from the body, wrists stacked over the elbows at the bottom.", "מרפקים בכ-45 מעלות מהגוף, שורש כף יד מעל המרפק למטה."),
    c("breath", "In as you lower, out as you press.", "שאיפה בירידה, נשיפה בדחיפה."),
  ],
  "y-fly": [
    c("feet", "Heels down, feet hip-width.", "עקבים על הרצפה, רגליים ברוחב האגן."),
    PLANK_LINE,
    c("shoulders", "Lift from the shoulder blades (down and back), not by shrugging.", "ההרמה מהשכמות (למטה ואחורה), לא מהרמת כתפיים."),
    c("arms", "Arms straight, thumbs up, hands finish above and slightly wider than the head.", "ידיים ישרות, אגודלים למעלה, הידיים מסיימות מעל הראש ומעט רחב ממנו."),
    c("back", "Ribs down: don't arch the lower back as the arms go overhead.", "צלעות למטה: לא לקשת את הגב התחתון כשהידיים עולות."),
    c("breath", "Out on the way up, in on the way down.", "נשיפה בעלייה, שאיפה בירידה."),
  ],
  triceps: [
    c("feet", "Feet together or staggered behind you; the more lean, the harder.", "רגליים צמודות או מדורגות מאחור; יותר הטיה = קשה יותר."),
    PLANK_LINE,
    c("arms", "Upper arms stay still and pointing forward; only the forearms move as you bend behind the head.", "הזרוע העליונה קבועה ומכוונת קדימה; רק האמות זזות כשמכופפים מאחורי הראש."),
    c("shoulders", "Shoulders away from the ears, elbows shoulder-width (not flaring out).", "כתפיים רחוק מהאוזניים, מרפקים ברוחב הכתפיים (לא נפתחים החוצה)."),
    BELLY_IN,
    c("breath", "In as you bend, out as you straighten.", "שאיפה בכיפוף, נשיפה ביישור."),
  ],
  "torso-rotation": [
    c("feet", "Feet hip-width, heels down; the feet don't twist.", "רגליים ברוחב האגן, עקבים למטה; כפות הרגליים לא מסתובבות."),
    c("pelvis", "Pelvis faces the anchor the whole time; the rotation comes from the ribs, not the hips.", "האגן פונה לעוגן כל הזמן; הסיבוב מגיע מבית החזה, לא מהאגן."),
    c("arms", "Arms straight, palms together, hands stay in line with the breastbone.", "ידיים ישרות, כפות צמודות, הידיים נשארות מול עצם החזה."),
    c("shoulders", "Shoulders and arms turn as one block.", "הכתפיים והידיים מסתובבות כיחידה אחת."),
    NECK_LONG,
    c("breath", "Out as you rotate, in as you come back to the middle.", "נשיפה בסיבוב, שאיפה בחזרה למרכז."),
  ],
  plank: [
    FEET_CRADLES,
    PLANK_LINE,
    BELLY_IN,
    HANDS_UNDER,
    NECK_LONG,
    c("breath", "Slow, steady breaths; don't hold your breath.", "נשימות איטיות וקבועות; לא לעצור את הנשימה."),
  ],
  "knee-tuck": [
    FEET_CRADLES,
    HANDS_UNDER,
    c("pelvis", "Pelvis rises slightly as the knees come in, and returns to a straight line, not lower.", "האגן מתרומם מעט כשהברכיים נכנסות, וחוזר לקו ישר, לא נמוך ממנו."),
    c("knees", "Knees come straight in toward the chest, together.", "הברכיים נכנסות ישר לכיוון החזה, יחד."),
    BELLY_IN,
    c("breath", "Out as you tuck, in as you extend.", "נשיפה בכיווץ, שאיפה ביישור."),
  ],
  situp: [
    c("feet", "Feet flat and hip-width, heels about a forearm's length from the glutes.", "כפות רגליים שטוחות ברוחב האגן, העקבים במרחק אמה מהישבן."),
    c("knees", "Knees bent and together-ish, pointing up; they don't fall open.", "ברכיים כפופות ומכוונות למעלה; לא נופלות לצדדים."),
    c("back", "Peel up one vertebra at a time and lower the same way; the lower back touches down last.", "לעלות חוליה אחרי חוליה ולרדת באותה דרך; הגב התחתון נוגע ברצפה אחרון."),
    c("arms", "Arms straight toward the anchor; they guide, the abs lift.", "ידיים ישרות לכיוון העוגן; הן מכוונות, הבטן מרימה."),
    c("head", "Chin tucked lightly (a fist's space from the chest); don't pull on the neck.", "סנטר מעט פנימה (רווח של אגרוף מהחזה); לא למשוך את הצוואר."),
    c("breath", "Out as you curl up, in as you lower.", "נשיפה בעלייה, שאיפה בירידה."),
  ],
  "side-plank": [
    c("feet", "Feet stacked in the cradles (or staggered for balance).", "כפות רגליים אחת על השנייה בעריסות (או מדורגות לאיזון)."),
    c("pelvis", "Hips high and pushed forward; a straight line from head to feet, no bending at the waist.", "אגן גבוה ודחוף קדימה; קו ישר מהראש לרגליים, בלי להתקפל במותן."),
    c("shoulders", "Elbow right under the shoulder; push the floor away, don't sink into the shoulder.", "מרפק בדיוק מתחת לכתף; לדחוף את הרצפה, לא לשקוע לתוך הכתף."),
    c("core", "Side of the waist tight; ribs and pelvis don't roll forward or back.", "צד המותן מכווץ; הצלעות והאגן לא מתגלגלים קדימה או אחורה."),
    NECK_LONG,
    c("breath", "Steady breaths through the hold.", "נשימה קבועה לאורך ההחזקה."),
  ],
  "mountain-climber": [
    FEET_CRADLES,
    HANDS_UNDER,
    c("pelvis", "Pelvis stays level and still; it doesn't bounce or twist with each knee.", "האגן מאוזן ויציב; לא קופץ ולא מסתובב עם כל ברך."),
    c("knees", "Knee drives straight toward the chest, alternating, controlled rather than fast.", "הברך נדחפת ישר לכיוון החזה, לסירוגין, בשליטה ולא במהירות."),
    BELLY_IN,
    c("breath", "Rhythmic: one breath out per knee drive.", "קצבית: נשיפה בכל דחיפת ברך."),
  ],
  pike: [
    FEET_CRADLES,
    HANDS_UNDER,
    c("pelvis", "Lift the hips straight up toward the ceiling, legs straight.", "להרים את האגן ישר לכיוון התקרה, רגליים ישרות."),
    c("back", "Back long and flat at the top (an upside-down V), not rounded.", "גב ארוך וישר למעלה (V הפוך), לא מעוגל."),
    c("head", "Head between the arms; look at the feet.", "ראש בין הידיים; מבט לכפות הרגליים."),
    c("breath", "Out as you lift, in as you lower to the plank.", "נשיפה בהרמה, שאיפה בירידה לפלאנק."),
  ],
};
