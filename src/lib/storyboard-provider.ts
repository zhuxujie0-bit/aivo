export interface StoryboardProviderShot {
  scene?: unknown;
  camera?: unknown;
  dialogue?: unknown;
}

const asString = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

// These terms describe a visible person in the frame, rather than product narration.
const VISIBLE_PERSON_WORDS = /真人|主播|主人公|主角|出镜|手持|对镜|上脸|上手|半身|怼脸|口播|人物|模特|宾客|host/i;
const PRODUCT_ONLY_WORDS = /空镜|纯产品|产品特写|摆盘|平铺|包装特写|静物|b-?roll|space/i;

/**
 * Routes shots with an explicit visible person to FAL, which accepts real-person
 * reference frames. Product narration alone must not change a product close-up's
 * Ark route.
 */
export function shotHasRealPerson(shot: StoryboardProviderShot, presenter: string): boolean {
  const visualText = `${asString(shot.scene)} ${asString(shot.camera)}`;
  const hasVisiblePerson = VISIBLE_PERSON_WORDS.test(visualText);

  if (presenter === "product" || presenter === "") return hasVisiblePerson;

  const hasDialogue = Boolean(asString(shot.dialogue));
  if (presenter === "digital-host") return hasDialogue || hasVisiblePerson;

  // Real-host / real-scene default to FAL unless the shot is explicitly product-only.
  if (!hasDialogue && PRODUCT_ONLY_WORDS.test(visualText) && !hasVisiblePerson) return false;
  return true;
}
