import { useId } from 'react';
import { slotArt } from './slotArt';

export function SlotArt({ prefix }: { prefix: string }) {
  const art = slotArt.replace(/(id="|url\(#)(slot-)/g, (_match, attribute, idStart) => attribute + prefix + idStart);
  return <div aria-hidden="true" style={{ position: 'absolute', width: 0, height: 0 }} dangerouslySetInnerHTML={{ __html: art }} />;
}

export function useSlotArtPrefix() {
  return 'qr' + useId().replace(/[^a-zA-Z0-9_-]/g, '') + '-';
}

export function SlotIcon({ symbol, prefix }: { symbol: string; prefix: string }) {
  return <svg className="qr-slot-icon" viewBox="0 0 64 64" aria-hidden="true"><use href={'#' + prefix + 'slot-art-' + symbol} /></svg>;
}
