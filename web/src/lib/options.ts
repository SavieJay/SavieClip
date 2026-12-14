/** Choices shown in forms. Shared by client and server. */

export const LANGUAGES = [
  { id: "en", label: "English" },
  { id: "pcm", label: "Nigerian Pidgin" },
  { id: "yo", label: "Yoruba" },
  { id: "ig", label: "Igbo" },
  { id: "ha", label: "Hausa" },
  { id: "fr", label: "French" },
] as const;

export const CONTENT_TYPES = [
  { id: "sermon", label: "Sermon or church service" },
  { id: "podcast", label: "Podcast or interview" },
  { id: "talk", label: "Talk, lecture or class" },
  { id: "other", label: "Something else" },
] as const;

export const ASPECTS = [
  { id: "9:16", label: "Vertical 9:16", hint: "TikTok, Reels, Shorts" },
  { id: "1:1", label: "Square 1:1", hint: "Feed posts" },
  { id: "16:9", label: "Wide 16:9", hint: "YouTube, X" },
] as const;

export const CAPTION_STYLES = [
  { id: "bold", label: "Bold", hint: "Big capitals, yellow highlight" },
  { id: "clean", label: "Clean", hint: "Sentence case, green highlight" },
  { id: "boxed", label: "Boxed", hint: "Dark box, orange highlight" },
  { id: "none", label: "No captions", hint: "Video only" },
] as const;

/** Bundled with the worker, and all able to write Yoruba, Igbo and Hausa letters. */
export const FONTS = [
  { id: "inter", label: "Inter" },
  { id: "montserrat", label: "Montserrat" },
  { id: "noto", label: "Noto Sans" },
  { id: "anton", label: "Anton" },
  { id: "fira", label: "Fira Sans" },
] as const;

export const CAPTION_POSITIONS = [
  { id: "lower", label: "Lower third" },
  { id: "middle", label: "Middle" },
] as const;

export const LOGO_POSITIONS = [
  { id: "top-left", label: "Top left" },
  { id: "top-right", label: "Top right" },
  { id: "bottom-left", label: "Bottom left" },
  { id: "bottom-right", label: "Bottom right" },
] as const;

export const LOGO_SIZES = [
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium" },
  { id: "large", label: "Large" },
] as const;

/** Default colours of each caption style, for the brand kit preview. */
export const STYLE_COLOURS: Record<string, { text: string; highlight: string }> = {
  bold: { text: "#FFFFFF", highlight: "#FFD400" },
  clean: { text: "#FFFFFF", highlight: "#5BE3A8" },
  boxed: { text: "#FFFFFF", highlight: "#FF8A3D" },
  none: { text: "#FFFFFF", highlight: "#FFD400" },
};

export type LanguageId = (typeof LANGUAGES)[number]["id"];
export type ContentTypeId = (typeof CONTENT_TYPES)[number]["id"];
export type AspectId = (typeof ASPECTS)[number]["id"];
export type FontId = (typeof FONTS)[number]["id"];
export type CaptionStyleId = (typeof CAPTION_STYLES)[number]["id"];

export const ids = <T extends readonly { id: string }[]>(list: T) =>
  list.map((x) => x.id) as unknown as [T[number]["id"], ...T[number]["id"][]];
