import { useId, useState } from 'react';
import { Copy } from 'lucide-react';
import { pix as t } from '../../../copy/corrida/pix';
import type { RidePix } from '../../../services/ridePayment';
import Button from '../../ui/Button';
import { simpleInput, simpleLabel } from '../../ui/classes';

/** The Pix of the ride or of the tip: copy the code first, then the picture for another phone (plans CP-10 and CP-11). */
export default function RidePixCode({ pix }: { pix: RidePix }) {
  const id = useId();
  const [copied, setCopied] = useState<'yes' | 'no' | null>(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pix.payload);
      setCopied('yes');
    } catch {
      setCopied('no');
    }
  };
  return <>
    <p>{t.como}</p>
    <Button type="button" variant="simple" onClick={() => void copy()}><Copy size={20} aria-hidden="true" /> {t.copiar}</Button>
    <p role="status">{copied === 'yes' ? t.copiado : copied === 'no' ? t.naoCopiou : ''}</p>
    <label htmlFor={`${id}-pix`} className={simpleLabel}>{t.codigo}</label>
    <textarea id={`${id}-pix`} readOnly rows={3} value={pix.payload} className={`${simpleInput} font-mono`} onFocus={event => event.currentTarget.select()} />
    {pix.image && <>
      <p>{t.ouLeia}</p>
      <img src={`data:image/png;base64,${pix.image}`} alt={t.qrAlt} width={208} height={208} className="h-52 w-52 rounded-lg border border-gray-200 bg-white p-1" />
    </>}
  </>;
}
