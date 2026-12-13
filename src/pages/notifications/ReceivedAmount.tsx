import { formatEuroCents } from "../../service/money";

// El text d'un repartiment rebut, a la llista i al detall. El backend només envia la part de
// l'usuari, mai el total repartit ni la d'un altre inversor.
export default function ReceivedAmount({ cents }: { cents: number }) {
  return (
    <>
      Has recibido <strong className="font-semibold text-foreground tabular-nums">{formatEuroCents(cents)}</strong>.
      El importe ya forma parte de tu saldo disponible.
    </>
  );
}
