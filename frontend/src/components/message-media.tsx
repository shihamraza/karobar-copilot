import { FileText, ImageOff, Mic } from "lucide-react";
import { useState } from "react";
import type { Message } from "@/lib/demo-data";

/** Attachment inside a chat bubble: voice note player + label, photo, or file link. */
export function MessageMedia({ m }: { m: Message }) {
  const [broken, setBroken] = useState(false);
  if (!m.mediaKind && !m.mediaUrl) return null;
  if (m.mediaKind === "audio") {
    return (
      <div className="mb-1.5 space-y-1.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold opacity-80"><Mic className="size-3.5" /> Voice note{m.text ? " · transcript" : ""}</p>
        {m.mediaUrl ? <audio controls preload="none" src={m.mediaUrl} className="h-8 w-56 max-w-full" /> : null}
      </div>
    );
  }
  if (m.mediaKind === "image" || !m.mediaKind) {
    if (!m.mediaUrl || broken)
      return <p className="mb-1.5 flex items-center gap-1.5 text-xs opacity-70"><ImageOff className="size-3.5" /> Photo (preview unavailable)</p>;
    return (
      <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mb-1.5 block">
        <img src={m.mediaUrl} alt="Photo sent in chat" onError={() => setBroken(true)} className="max-h-56 rounded-lg object-cover" loading="lazy" />
      </a>
    );
  }
  return m.mediaUrl ? <a href={m.mediaUrl} target="_blank" rel="noreferrer" className="mb-1.5 flex items-center gap-1.5 text-xs underline"><FileText className="size-3.5" /> Attachment</a> : null;
}
