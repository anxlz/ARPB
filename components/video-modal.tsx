"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

type VideoModalProps = {
  open: boolean;
  onClose: () => void;
  videoUrl: string;
  title: string;
};

// Same MIME-detection logic as video-thumbnail.tsx — kept as a small local
// copy rather than a shared import so each component stays a single file,
// matching the rest of this codebase's component structure.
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

export function VideoModal({ open, onClose, videoUrl, title }: VideoModalProps) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    // Prevent the page from scrolling behind the modal while it's open.
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-lg bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="font-semibold text-card-foreground">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {/* key={videoUrl} forces a fresh <video> element per exercise, so the
            browser doesn't keep playing/showing the previous clip. An
            explicit <source type> (rather than relying on the src
            extension) makes sure a `.webm` clip is never mislabeled as
            `video/mp4` or vice versa. */}
        <video key={videoUrl} controls autoPlay playsInline className="max-h-[70vh] w-full bg-black">
          <source src={videoUrl} type={videoMimeType(videoUrl)} />
          Your browser doesn&apos;t support embedded video.
        </video>
      </div>
    </div>
  );
}
