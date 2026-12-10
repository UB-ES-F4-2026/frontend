import { Card } from "@heroui/react";

// «Oportunidades guardadas» (US01.10): de moment només reserva la pestanya i la ruta; la llista
// d'oportunitats guardades hi arriba amb les tasques que en depenen.
export default function SavedOpportunitiesPage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="flex max-w-2xl flex-col gap-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Oportunidades guardadas</h1>
          <p className="mt-2 text-muted">Consulta las oportunidades que has guardado.</p>
        </div>

        <Card className="flex flex-col items-center gap-1 border border-dashed border-border p-8 text-center shadow-none">
          <h2 className="text-lg font-semibold text-foreground">Sección en preparación</h2>
          <p className="text-sm text-muted">Todavía no puedes consultar tus oportunidades guardadas desde aquí.</p>
        </Card>
      </div>
    </div>
  );
}
