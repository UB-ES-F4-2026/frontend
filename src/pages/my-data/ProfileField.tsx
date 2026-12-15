interface ProfileFieldProps {
  label: string;
  // null: la dada no està informada al compte.
  value: string | null;
}

// Una dada del compte. En mòbil l'etiqueta va sobre el valor; a partir de sm, en dues columnes.
export default function ProfileField({ label, value }: ProfileFieldProps) {
  return (
    <div className="flex flex-col gap-1 px-5 py-4 sm:grid sm:grid-cols-[12rem_minmax(0,1fr)] sm:items-baseline sm:gap-6 sm:px-6">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 font-medium text-foreground wrap-break-word">
        {value ?? <span className="font-normal text-muted">Sin indicar</span>}
      </dd>
    </div>
  );
}
