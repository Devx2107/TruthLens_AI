import { useEffect, useRef } from 'react';
import { researchClaim } from '../lib/analyze';
import '../../truthlens-extension/research.js';

declare global {
  interface Window {
    mountTruthLensResearch: (
      host: HTMLElement, claim: string, request: (claim: string) => Promise<unknown>
    ) => (() => void) | undefined;
  }
}

export default function LiveResearch({ claim }: { claim: string }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (host.current) return window.mountTruthLensResearch(host.current, claim, researchClaim);
  }, [claim]);
  return <div ref={host} className="mt-3 min-w-0 border-t border-cyan-500/20 text-slate-700 dark:text-slate-200" />;
}
