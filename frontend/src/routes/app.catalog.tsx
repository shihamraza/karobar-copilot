import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Camera, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";

import { EmptyNote, PageHeader, Stamp } from "@/components/paper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { rs, type Product } from "@/lib/demo-data";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/app/catalog")({
  head: () => ({ meta: [{ title: "Products & recipes — Karobar Copilot" }] }),
  component: CatalogPage,
});

const field = "h-9 w-full rounded-md border border-input bg-card px-3 text-sm";
const isUrdu = (t: string) => /[؀-ۿ]/.test(t);
type Draft = Omit<Product, "biz" | "id"> & { id?: string };
const blank = (): Draft => ({ name: "", aliases: [], category: "", price: 0, cost: 0, unit: "piece", variants: [], recipe: [], active: true });

// FR-CAT-5 [C], mock: what a Bedrock vision model might draft from a menu photo. The owner reviews before saving.
const PHOTO_DRAFT: Record<string, Draft[]> = {
  home_bakery: [{ ...blank(), name: "Lemon tart", category: "Tea time", price: 1400, cost: 600, unit: "box", aliases: ["lemon tart", "tart", "لیمن ٹارٹ"] }, { ...blank(), name: "Pineapple cake", category: "Cakes", price: 2600, cost: 1200, unit: "kg", aliases: ["pineapple", "انناس کیک"] }],
  restaurant: [{ ...blank(), name: "Mutton karahi", category: "Mains", price: 3600, cost: 2200, unit: "full", aliases: ["mutton karahi", "مٹن کڑاہی"], variants: [{ name: "full", delta: 0 }, { name: "half", delta: -1700 }] }, { ...blank(), name: "Lassi", category: "Drinks", price: 220, cost: 80, unit: "glass", aliases: ["lassi", "لسی"] }],
  general: [{ ...blank(), name: "Sugar 1 kg", category: "Grocery", price: 160, cost: 140, unit: "pack", aliases: ["cheeni", "sugar", "چینی"] }],
};

function CatalogPage() {
  const { allProducts, inventory, toggleProduct, biz } = useStore();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [photo, setPhoto] = useState(false);
  const [q, setQ] = useState("");
  const shown = allProducts.filter((p) => !q.trim() || [p.name, p.category, ...p.aliases].some((v) => v.toLowerCase().includes(q.trim().toLowerCase())));
  return (
    <>
      <PageHeader kicker="Everything you sell" title="Products & recipes" sub="The bot recognises each product by its names in English, Roman Urdu and Urdu script. Recipes tell the ledger how much stock each sale uses.">
        <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search products" placeholder="Search name or alias" className={cn(field, "w-52")} />
        <Button variant="outline" onClick={() => setPhoto(true)}><Camera /> From a menu photo</Button>
        <Button onClick={() => setEditing(blank())}><Plus /> New product</Button>
      </PageHeader>
      {shown.length === 0 ? <EmptyNote>No products match</EmptyNote> : null}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shown.map((p) => (
          <article key={p.id} className={cn("paper-card flex flex-col p-5", !p.active && "opacity-60")}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-primary">{p.category}</p>
              {!p.active ? <Stamp tone="ink">Inactive</Stamp> : null}
            </div>
            <h2 className="font-display text-xl font-semibold">{p.name}</h2>
            <p className="mt-1 text-sm tabular-nums text-muted-foreground">{rs(p.price)} per {p.unit} · costs {rs(p.cost)} · {Math.round(((p.price - p.cost) / Math.max(p.price, 1)) * 100)}% margin</p>
            <p className="mt-3 flex flex-wrap gap-1.5">{p.aliases.map((a) => <span key={a} dir="auto" className={cn("rounded-full bg-accent px-2.5 py-0.5 text-xs", isUrdu(a) && "urdu py-0 text-sm")}>{a}</span>)}</p>
            {p.variants.length ? <p className="mt-3 text-xs text-muted-foreground">Variants: {p.variants.map((v) => `${v.name} (${rs(p.price + v.delta)})`).join(", ")}</p> : null}
            <p className="hand mt-2 text-lg leading-tight text-muted-foreground">{p.recipe.length ? `Uses ${p.recipe.map(([id, qty]) => `${qty} ${inventory.find((i) => i.id === id)?.unit ?? ""} ${inventory.find((i) => i.id === id)?.name.toLowerCase() ?? ""}`).join(", ")}` : "No recipe: stock isn't tracked"}</p>
            <div className="mt-auto flex gap-2 pt-4">
              <Button size="sm" variant="outline" onClick={() => setEditing({ ...p })}><Pencil /> Edit</Button>
              <Button size="sm" variant="ghost" onClick={() => toggleProduct(p.id)}><EyeOff /> {p.active ? "Deactivate" : "Reactivate"}</Button>
            </div>
          </article>
        ))}
      </div>
      {editing ? <ProductDialog draft={editing} onClose={() => setEditing(null)} /> : null}
      <Dialog open={photo} onOpenChange={setPhoto}>
        <DialogContent className="tex-paper sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl">Draft products from a menu photo</DialogTitle>
            <DialogDescription>Live mode sends the photo to S3 and a Bedrock vision model. Mock mode shows a sample draft. Nothing is saved until you review each item.</DialogDescription>
          </DialogHeader>
          <input type="file" accept="image/*" aria-label="Menu photo" className="text-sm file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1.5" />
          <ul className="divide-y divide-border rounded-md border border-border bg-card text-sm">
            {(PHOTO_DRAFT[biz] ?? []).map((d) => (
              <li key={d.name} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0"><span className="block font-medium">{d.name}</span><span className="block truncate text-xs text-muted-foreground" dir="auto">{rs(d.price)} · {d.aliases.join(", ")}</span></span>
                <Button size="sm" variant="outline" onClick={() => { setPhoto(false); setEditing({ ...d }); }}>Review</Button>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ProductDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const { saveProduct, inventory } = useStore();
  const [d, setD] = useState<Draft>(draft);
  const [alias, setAlias] = useState("");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const valid = d.name.trim() && d.price > 0 && d.cost >= 0;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="tex-paper max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="font-display text-2xl">{d.id ? `Edit ${draft.name}` : "New product"}</DialogTitle>
          <DialogDescription>Add every way customers write it: English, Roman Urdu and Urdu script.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1.5"><span className="font-medium">Name</span><input value={d.name} onChange={(e) => set("name", e.target.value)} maxLength={60} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Category</span><input value={d.category} onChange={(e) => set("category", e.target.value)} maxLength={40} className={field} /></label>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <label className="grid gap-1.5"><span className="font-medium">Price (Rs)</span><input type="number" min={0} value={d.price} onChange={(e) => set("price", Number(e.target.value))} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Cost (Rs)</span><input type="number" min={0} value={d.cost} onChange={(e) => set("cost", Number(e.target.value))} className={field} /></label>
            <label className="grid gap-1.5"><span className="font-medium">Unit</span><input value={d.unit} onChange={(e) => set("unit", e.target.value)} maxLength={20} className={field} /></label>
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium">Aliases</span>
            <div className="flex flex-wrap gap-1.5">{d.aliases.map((a) => <span key={a} dir="auto" className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-xs">{a}<button type="button" aria-label={`Remove alias ${a}`} onClick={() => set("aliases", d.aliases.filter((x) => x !== a))} className="text-muted-foreground hover:text-destructive">×</button></span>)}</div>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = alias.trim().toLowerCase(); if (v && !d.aliases.includes(v)) set("aliases", [...d.aliases, v]); setAlias(""); }}>
              <input dir="auto" value={alias} onChange={(e) => setAlias(e.target.value)} maxLength={40} placeholder="e.g. karahi, کڑاہی" aria-label="New alias" className={field} />
              <Button type="submit" variant="outline">Add</Button>
            </form>
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium">Variants <span className="font-normal text-muted-foreground">(price difference)</span></span>
            {d.variants.map((v, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
                <input aria-label="Variant name" value={v.name} onChange={(e) => set("variants", d.variants.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={field} />
                <input aria-label="Price difference" type="number" value={v.delta} onChange={(e) => set("variants", d.variants.map((x, j) => (j === i ? { ...x, delta: Number(e.target.value) } : x)))} className={field} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove variant" onClick={() => set("variants", d.variants.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => set("variants", [...d.variants, { name: "half", delta: 0 }])}><Plus /> Add variant</Button>
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium">Recipe <span className="font-normal text-muted-foreground">(stock used per {d.unit || "unit"})</span></span>
            {d.recipe.map(([id, qty], i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] gap-2">
                <select aria-label="Stock item" value={id} onChange={(e) => set("recipe", d.recipe.map((r, j) => (j === i ? [e.target.value, r[1]] as [string, number] : r)))} className={field}>{inventory.map((it) => <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>)}</select>
                <input aria-label="Quantity per unit" type="number" step="0.01" min={0} value={qty} onChange={(e) => set("recipe", d.recipe.map((r, j) => (j === i ? [r[0], Number(e.target.value)] as [string, number] : r)))} className={field} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove recipe line" onClick={() => set("recipe", d.recipe.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
            {inventory.length ? <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => set("recipe", [...d.recipe, [inventory[0]!.id, 1]])}><Plus /> Add recipe line</Button> : null}
          </div>
        </div>
        <DialogFooter className="items-center gap-3 sm:justify-between">
          <p className="text-xs text-muted-foreground">Margin {d.price ? Math.round(((d.price - d.cost) / d.price) * 100) : 0}%</p>
          <Button disabled={!valid} onClick={() => { saveProduct({ ...d, name: d.name.trim(), aliases: d.aliases.length ? d.aliases : [d.name.trim().toLowerCase()] }); onClose(); }}>Save product</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
