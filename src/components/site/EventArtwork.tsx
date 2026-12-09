import { useState, type ImgHTMLAttributes } from "react";
import { ImageOff } from "lucide-react";

type EventArtworkProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "onError" | "src"> & {
  src?: string | undefined;
  sources?: readonly string[] | undefined;
};

export function EventArtwork({ src, sources, ...imageProps }: EventArtworkProps) {
  const [unavailableSources, setUnavailableSources] = useState<string[]>([]);
  const uploadedImages = [...new Set([...(sources ?? []), ...(src ? [src] : [])])];
  const displaySource = uploadedImages.find((image) => !unavailableSources.includes(image));

  if (!displaySource) {
    return (
      <div
        role="img"
        aria-label={imageProps.alt || (uploadedImages.length ? "Uploaded event image unavailable" : "No event image uploaded")}
        className={`grid place-content-center justify-items-center gap-2 bg-muted p-4 text-center text-xs text-muted-foreground ${imageProps.className ?? ""}`}
      >
        <ImageOff aria-hidden="true" className="size-6" />
        <span>{uploadedImages.length ? "Uploaded image unavailable" : "No image uploaded"}</span>
      </div>
    );
  }

  return (
    <img
      {...imageProps}
      src={displaySource}
      onError={() => {
        setUnavailableSources((current) => current.includes(displaySource) ? current : [...current, displaySource]);
      }}
    />
  );
}
