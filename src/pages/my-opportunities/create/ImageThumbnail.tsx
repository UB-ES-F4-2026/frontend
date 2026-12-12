import { useEffect, useRef } from "react";
import { CloseButton } from "@heroui/react";
import { isNewImage, type DraftImage } from "./opportunityDraft";

interface ImageThumbnailProps {
  image: DraftImage;
  isCover: boolean;
  onRemove: () => void;
}

// Vista prèvia d'una imatge: una triada ara, abans de pujar-la, o una que ja estava desada.
export default function ImageThumbnail({ image, isCover, onRemove }: ImageThumbnailProps) {
  const element = useRef<HTMLImageElement>(null);
  const isNew = isNewImage(image);
  const name = isNew ? image.name : `Imagen ${image.position + 1}`;

  // L'adreça temporal d'un fitxer nou es crea i s'allibera amb l'efecte (en treure la imatge o
  // sortir del formulari) i s'assigna directament a la imatge, sense passar per l'estat.
  useEffect(() => {
    if (!isNewImage(image)) return;
    const objectUrl = URL.createObjectURL(image);
    if (element.current) element.current.src = objectUrl;
    return () => URL.revokeObjectURL(objectUrl);
  }, [image]);

  return (
    <div className="relative h-24 w-32 overflow-hidden rounded-lg border border-border bg-muted/20">
      <img ref={element} src={isNew ? undefined : image.url} alt={name} className="size-full object-cover" />
      {isCover && (
        <span className="absolute bottom-1.5 left-1.5 rounded-md bg-warning px-1.5 py-0.5 text-xs font-semibold text-warning-foreground">
          Portada
        </span>
      )}
      <CloseButton aria-label={`Eliminar ${isNew ? name : name.toLowerCase()}`} className="absolute right-1.5 top-1.5" onPress={onRemove} />
    </div>
  );
}
