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
] as const;

export type LanguageId = (typeof LANGUAGES)[number]["id"];
export type ContentTypeId = (typeof CONTENT_TYPES)[number]["id"];
export type AspectId = (typeof ASPECTS)[number]["id"];
export type CaptionStyleId = (typeof CAPTION_STYLES)[number]["id"];

export const ids = <T extends readonly { id: string }[]>(list: T) =>
  list.map((x) => x.id) as unknown as [T[number]["id"], ...T[number]["id"][]];
