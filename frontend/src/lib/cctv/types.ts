// Optional restaurant CCTV module (FR-RST-1…12). Everything for the live camera lives in src/lib/cctv/
// plus routes/app.camera.tsx, so deleting both removes the module (NFR-MAIN-4).

/** A detected person, in percent of the frame (same units as table zones). */
export type Box = { x: number; y: number; w: number; h: number; score: number };

export type Engine = "browser" | "rekognition" | "fake";

export type ZoneRect = { tableId: number; x: number; y: number; w: number; h: number };

export const centre = (b: { x: number; y: number; w: number; h: number }) => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2 });
export const centreIn = (b: { x: number; y: number; w: number; h: number }, z: ZoneRect) => {
  const { cx, cy } = centre(b);
  return cx >= z.x && cx <= z.x + z.w && cy >= z.y && cy <= z.y + z.h;
};
