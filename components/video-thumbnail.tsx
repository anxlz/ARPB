"use client";

import { useState, type MouseEvent } from "react";
import Image from "next/image";
import { Play } from "lucide-react";
import { cn } from "@/lib/utils";

type VideoThumbnailProps = {
  thumbnailUrl?: string;
  videoUrl?: string;
  alt: string;
  fallbackLetter: string;
  className?: string;
  // Called on click when a video exists — typically opens the popup.
  onOpenVideo?: () => void;
  // Called on click when there's no video — lets the caller keep whatever
  // click behavior (e.g. "select this exercise") the thumbnail had before.
  onClickFallback?: () => void;
};

export function VideoThumbnail({
  thumbnailUrl,
  videoUrl,
  alt,
  fallbackLetter,
  className,
  onOpenVideo,
  onClickFallback,
}: VideoThumbnailProps) {
  const [hovering, setHovering] = useState(false);

  function handleClick(e: MouseEvent) {
    if (videoUrl) {
      // Don't let a parent card's own onClick (e.g. "select this exercise")
      // also fire — the thumbnail is its own click target when a video
      // preview exists.
      e.stopPropagation();
      onOpenVideo?.();
    } else {
      onClickFallback?.();
    }
  }

  return (
    <div
      className={cn("relative overflow-hidden bg-muted", videoUrl && "cursor-pointer", className)}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onClick={handleClick}
    >
      {hovering && videoUrl ? (
        <video
          key={videoUrl}
          src={videoUrl}
          autoPlay
          muted
          loop
          playsInline
          className="h-full w-full object-cover"
        />
      ) : thumbnailUrl ? (
        <Image src={encodeURI(thumbnailUrl)} alt={alt} fill sizes="(max-width: 640px) 50vw, 25vw" className="object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-muted-foreground">
          {fallbackLetter}
        </div>
      )}

      {videoUrl && !hovering && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
          <Play className="h-6 w-6 fill-white text-white drop-shadow" />
        </div>
      )}
    </div>
  );
}
