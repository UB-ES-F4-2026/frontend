import type { ReactNode } from "react";

interface AuthPanelProps {
  image: string;
  children: ReactNode;
}

// Panell lateral compartit pel registre i l'inici de sessió. Només es mostra des de md
// i s'adapta a l'alçada disponible; la fotografia és decorativa.
const AuthPanel = ({ image, children }: AuthPanelProps) => (
  <div className="hidden md:block">
    <aside aria-labelledby="auth-panel-title" className="register-panel sticky top-[89px] flex h-[calc(100svh-113px)] w-full flex-col overflow-hidden rounded-tr-[64px] bg-background text-foreground">
      <div className="shrink-0 p-[clamp(16px,3vw,32px)]">
        <p className="mb-3 text-[11px] uppercase tracking-widest text-foreground/85">Personas y posibilidades</p>
        <h2 id="auth-panel-title" className="text-[clamp(24px,min(3.5vw,6vh),44px)] font-medium leading-[1.1] tracking-tight">
          {children}
        </h2>
      </div>
      <img src={image} alt="" width="900" height="1350" className="min-h-0 w-full flex-1 object-cover object-center" />
    </aside>
  </div>
);

export default AuthPanel;
