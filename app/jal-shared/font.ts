/**
 * Waits for the headline font. Next.js adds a fallback face built on local Arial, which Android doesn't have,
 * and one missing face rejects the whole load. So ask for the real font only, and never let a font stop the scene.
 */
export async function loadFont(family: string, text: string) {
  try {
    await document.fonts.load(`600 100px ${family.split(",")[0]}`, text);
  } catch (error) {
    console.warn("Headline font did not load:", error);
  }
}
