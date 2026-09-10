"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

type VideoThumbnailProps = {
  thumbnailUrl?: string;
  videoUrl?: string;
  alt: string;
  fallbackLetter: string;
  className?: string;
  // Called on click when a video exists — typically opens the popup. This
  // is the touch-device / keyboard-free way to actually watch the clip,
  // since hover-to-preview doesn't exist reliably (or at all) there.
  onOpenVideo?: () => void;
  // Called on click when there's no video — lets the caller keep whatever
  // click behavior (e.g. "select this exercise") the thumbnail had before.
  onClickFallback?: () => void;
};

// `.webm` and `.mp4` (this library's two real formats, plus a couple of
// others just in case) need their correct MIME type on the <source> tag —
// a browser that's told a `.webm` file is `video/mp4` will refuse to play
// it instead of just guessing right from the extension.
function videoMimeType(url: string): string {
  const clean = url.split("?")[0].split("#")[0];
  const ext = clean.slice(clean.lastIndexOf(".") + 1).toLowerCase();
  switch (ext) {
    case "webm":
      return "video/webm";
    case "mov":
      return "video/quicktime";
    case "ogg":
    case "ogv":
      return "video/ogg";
    case "mp4":
    default:
      return "video/mp4";
  }
}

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
  // Defaults to false so the very first render (server + first client
  // paint) always shows the plain image — avoids a hydration mismatch and
  // means touch devices, which never report `(hover: hover)`, simply never
  // flip this on.
  const [canHover, setCanHover] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const hoverQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    setCanHover(hoverQuery.matches);
    setReducedMotion(motionQuery.matches);

    const onHoverChange = (e: MediaQueryListEvent) => setCanHover(e.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    hoverQuery.addEventListener("change", onHoverChange);
    motionQuery.addEventListener("change", onMotionChange);
    return () => {
      hoverQuery.removeEventListener("change", onHoverChange);
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  // Video only ever plays when: there is one, the pointer genuinely
  // supports hover (real mouse/trackpad — never touch), the person hasn't
  // asked the OS to reduce motion, and the cursor is actually over the
  // card right now. Any one of those being false just means "show the
  // image" — never a broken/half-loaded video state.
  const showVideo = Boolean(videoUrl) && hovering && canHover && !reducedMotion;

  function handleMouseEnter() {
    if (canHover) setHovering(true);
  }

  function handleMouseLeave() {
    setHovering(false);
    // The <video> is about to unmount (React stops rendering it below),
    // which already halts playback — this is just belt-and-suspenders so
    // nothing keeps decoding in the moment before that unmount commits,
    // and so a re-hover always restarts from the beginning rather than
    // resuming mid-clip.
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }

  function handleClick(e: MouseEvent) {
    if (videoUrl) {
      // Don't let a parent card's own onClick (e.g. "select this exercise")
      // also fire — the thumbnail is its own click target when a video
      // preview exists, so tapping it (touch) or clicking it (desktop)
      // opens the full popup instead.
      e.stopPropagation();
      onOpenVideo?.();
    } else {
      onClickFallback?.();
    }
  }

  return (
    <div
      className={cn("relative overflow-hidden bg-muted", videoUrl && "cursor-pointer", className)}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onClick={handleClick}
    >
      {/* The image is always the base layer, so there both is never a gap
          before the video loads and it's what re-appears the instant the
          video is hidden again on mouse-leave. */}
      {thumbnailUrl ? (
        <Image
          src={encodeURI(thumbnailUrl)}
          alt={alt}
          fill
          sizes="(max-width: 640px) 50vw, 25vw"
          className="object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-muted-foreground">
          {fallbackLetter}
        </div>
      )}

      {/* Only mounted while actually hovering, so the browser never even
          starts fetching a clip nobody asked to see, and moving between
          cards in a grid can't leave two videos playing at once. */}
      {showVideo && videoUrl && (
        <video
          ref={videoRef}
          key={videoUrl}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          aria-hidden="true"
          tabIndex={-1}
          className="absolute inset-0 h-full w-full object-cover"
        >
          <source src={videoUrl} type={videoMimeType(videoUrl)} />
        </video>
      )}
    </div>
  );
}
