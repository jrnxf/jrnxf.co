// joins class names. Not tailwind-merge: it read font-['Fraunces',serif] as a font weight and dropped it beside
// font-light, so the serif lines fell back to the mono face. A class that varies is left out of shared strings instead.
export { clsx as cn } from "clsx";
