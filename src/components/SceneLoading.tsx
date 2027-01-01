import { useEffect, useState } from 'react';

/** What is seen while a scene gets ready. It waits a little, because most of the time there is no need. */
export function SceneLoading() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), 350);
    return () => clearTimeout(timer);
  }, []);
  if (!late) return null;
  return (
    <div role="status" className="aparece pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-4">
      <span className="h-9 w-9 animate-spin rounded-full border-2 border-white/20 border-t-white/90 motion-reduce:animate-none" aria-hidden="true" />
      <p className="text-base text-[#C3CFDD]">Preparando la escena…</p>
    </div>
  );
}
