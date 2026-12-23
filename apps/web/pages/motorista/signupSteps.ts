import type { DossierDue, DriverDossier, DriverFileKind } from '../../services/driverDossier';
import type { RideDashboard } from '../../services/rides';

/** Order of the photos: first about the person, then about the car. */
export const PHOTOS: readonly DriverFileKind[] = [
  'driver_photo', 'driver_license', 'municipal_permit', 'vehicle_photo', 'vehicle_license', 'vehicle_certificate', 'insurance',
];

/** The first photo still to be sent; `sent` are the ones accepted after this reading of the server. */
export const missingPhoto = (dossier: DriverDossier, sent: readonly DriverFileKind[] = []): DriverFileKind | undefined =>
  PHOTOS.find(kind => !sent.includes(kind) && !dossier.files.some(file => file.kind === kind));

export type SignupState = 'fechado' | 'carro' | 'dados' | 'fotos' | 'analise' | 'devolvido' | 'aprovado' | 'vencido';

export interface SignupReading {
  dashboard: RideDashboard;
  open: boolean;
  version?: string;
  retentionDays?: number;
  dossier: DriverDossier | null;
  due: DossierDue | null;
}

/** Where the registration is, from what the server has: leaving and coming back always lands on the right step. */
export const signupState = ({ dashboard, open, version, dossier }: SignupReading, today: string): SignupState => {
  if (!dashboard.enabled) return 'fechado';
  const { driver } = dashboard;
  const valid = driver?.status === 'approved' && (!driver.valid_until || driver.valid_until >= today);
  // In the rehearsal only the car is asked: no real document goes there
  if (dashboard.simulation) return valid ? 'aprovado' : driver?.status === 'pending' ? 'analise' : driver?.status === 'approved' ? 'vencido' : 'carro';
  if (!open || !version) return 'fechado';
  if (!dossier) return 'dados';
  if (dossier.status === 'draft') return 'fotos';
  if (dossier.status === 'submitted') return 'analise';
  if (dossier.status === 'rejected') return 'devolvido';
  return valid ? 'aprovado' : 'vencido';
};

export const PLATE = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;
/** As the person types: capitals, without the dash or spaces. */
export const cleanPlate = (text: string): string => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
