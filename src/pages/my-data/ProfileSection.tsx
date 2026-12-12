import type { ReactNode } from "react";
import { Card } from "@heroui/react";
import Icon, { type ICONS } from "../opportunities/common/OpportunityIcon";

interface ProfileSectionProps {
  id: string;
  title: string;
  icon: keyof typeof ICONS;
  // Files ProfileField: la llista ja és el <dl>.
  children: ReactNode;
}

// Un apartat de «Mis datos»: capçalera amb icona i les dades en files separades per una línia.
export default function ProfileSection({ id, title, icon, children }: ProfileSectionProps) {
  return (
    <section aria-labelledby={id}>
      <Card className="gap-0 overflow-hidden border border-border p-0 shadow-none">
        <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
            <Icon name={icon} size={20} />
          </span>
          <h2 id={id} className="text-lg font-semibold text-foreground">
            {title}
          </h2>
        </div>
        <dl className="divide-y divide-border">{children}</dl>
      </Card>
    </section>
  );
}
