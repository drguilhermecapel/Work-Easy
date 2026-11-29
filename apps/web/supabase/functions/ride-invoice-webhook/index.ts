import { serve } from '../_runtime/supabase.ts';
import { rideWebhook } from '../_shared/ride-psp.ts';
import { invoiceContract, invoiceDeps } from '../_runtime/ride-invoice.ts';
serve((req) => rideWebhook(req, invoiceDeps, invoiceContract));
