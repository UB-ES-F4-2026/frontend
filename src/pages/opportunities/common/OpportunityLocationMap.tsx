const MAP_SPAN_DEGREES = 0.02;

const LocationMap = ({ latitude, longitude }: { latitude: number | null; longitude: number | null }) => {
  // L'API envia els Decimal com a text i null si no hi ha punt públic. Number(null) és 0: sense
  // descartar-lo abans, es dibuixaria un mapa a 0,0.
  const numLat = latitude === null ? NaN : Number(latitude);
  const numLon = longitude === null ? NaN : Number(longitude);

  if (Number.isNaN(numLat) || Number.isNaN(numLon)) {
    return (
      <div className="flex min-h-60 items-center justify-center rounded-medium border border-default-200 bg-default-50 min-[960px]:flex-[2]">
        <p className="rounded-full border border-default-200 bg-background px-4 py-2 text-small text-default-500">
          Mapa no disponible
        </p>
      </div>
    );
  }

  const bbox = [
    numLon - MAP_SPAN_DEGREES,
    numLat - MAP_SPAN_DEGREES,
    numLon + MAP_SPAN_DEGREES,
    numLat + MAP_SPAN_DEGREES,
  ].join(",");

  return (
    <iframe
      title="Mapa de la ubicación aproximada"
      src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${numLat},${numLon}`}
      loading="lazy"
      referrerPolicy="no-referrer"
      className="h-60 w-full rounded-medium border border-default-200 min-[960px]:flex-[2]"
    />
  );
};

export default LocationMap;