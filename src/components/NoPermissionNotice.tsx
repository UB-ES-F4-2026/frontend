import { Link } from "react-router";
import { buttonVariants, Card } from "@heroui/react";

// Es mostra quan un compte sense els permisos necessaris obre una secció restringida (US07.0, criteri 10).
export default function NoPermissionNotice() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <Card role="alert" className="flex max-w-3xl flex-col items-center gap-3 p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-foreground">No tienes permisos para acceder a esta sección.</h1>
        <Link
          to="/"
          className={`${buttonVariants({ variant: "primary" })} mt-2 bg-warning text-warning-foreground hover:bg-warning/90`}
        >
          Volver al inicio
        </Link>
      </Card>
    </div>
  );
}
