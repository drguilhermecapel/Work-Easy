import { serve } from '../_runtime/supabase.ts';
import { rideCheckout } from '../_shared/ride-psp.ts';
import { invoiceContract, invoiceDeps } from '../_runtime/ride-invoice.ts';
serve((req) => rideCheckout(req, invoiceDeps, invoiceContract));
