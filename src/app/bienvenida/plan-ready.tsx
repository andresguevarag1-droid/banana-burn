// #357: "Tu plan ya está armado", justo antes de pagar: lo que la persona acaba de crear, con íconos y sin texto plano.
import { Barbell, ForkKnife, Target } from "@/components/icons";

export type ReadyItem = { icon: "barbell" | "target" | "food"; title: string; detail: string };
const ICONS = { barbell: Barbell, target: Target, food: ForkKnife } as const;

export function PlanReady({ items }: { items: ReadyItem[] }) {
  return (
    <ul className="grid gap-2.5 rounded-[1.5rem] bg-ink p-4 text-white shadow-sm">
      {items.map(({ icon, title, detail }) => {
        const Icon = ICONS[icon];
        return (
          <li key={title} className="flex items-start gap-3">
            <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-banana text-ink"><Icon weight="duotone" className="size-5" /></span>
            <div className="min-w-0 pt-0.5">
              <p className="font-extrabold text-balance tabular-nums">{title}</p>
              <p className="text-sm text-white/75 text-pretty">{detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
