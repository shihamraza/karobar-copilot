import type { Lang } from "@/lib/bot";
import { cn } from "@/lib/utils";

/** Which language to reply in, at a glance: EN, Roman Urdu or Urdu script. */
export function LangChip({ lang, className }: { lang: Lang | undefined; className?: string }) {
  if (!lang) return null;
  const label = lang === "en" ? "EN" : lang === "roman" ? "RU" : "اردو";
  return <span title={lang === "en" ? "Replies in English" : lang === "roman" ? "Replies in Roman Urdu" : "Replies in Urdu script"} className={cn("inline-flex h-4 items-center rounded-sm border border-current px-1 text-[9px] font-bold leading-none opacity-75", lang === "urdu" && "font-urdu text-[10px]", className)}>{label}</span>;
}
