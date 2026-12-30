import { clsx } from "clsx";

export default function PageWrapper({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      className={clsx(
        "mx-auto mt-safe-16 min-h-[calc(100dvh-4rem-env(safe-area-inset-top))] max-w-6xl px-safe-4 pt-8 pb-safe-8 sm:min-h-dvh",
        className
      )}
    >
      {children}
    </main>
  );
}
