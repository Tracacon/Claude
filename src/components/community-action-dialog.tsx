"use client";

import { useId, useRef, useState, type ReactNode } from "react";

/** Native dialog: keeps focus inside, supports Escape, and returns focus to the trigger. */
export function CommunityActionDialog({
  title, closeLabel, trigger, children,
}: {
  title: string;
  closeLabel: string;
  trigger: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState(false);
  const close = () => dialogRef.current?.close();

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={active}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-cream/85 hover:bg-tint/10"
        onClick={() => {
          dialogRef.current?.showModal();
          setActive(true);
        }}
      >
        {trigger}
      </button>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl border-2 border-ink bg-night-2 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] text-cream shadow-2xl backdrop:bg-night/75 sm:inset-0 sm:m-auto sm:h-fit sm:w-[calc(100%_-_2rem)] sm:max-w-md sm:rounded-3xl sm:pb-4"
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) close();
        }}
        onClose={() => {
          setActive(false);
          triggerRef.current?.focus({ preventScroll: true });
        }}
      >
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-line pb-2">
          <h2 id={titleId} className="min-w-0 text-lg font-bold normal-case">{title}</h2>
          <button type="button" className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-tint/10" aria-label={closeLabel} onClick={close}>
            <span aria-hidden className="text-xl">×</span>
          </button>
        </div>
        {active && children}
      </dialog>
    </>
  );
}
