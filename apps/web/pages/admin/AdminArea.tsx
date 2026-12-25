import { Navigate, Route, Routes } from 'react-router-dom';
import { adminRoutes } from './routes';

/** The whole administration, loaded only at its own addresses: who comes for a service does not download its table of pages. */
const AdminArea = () => (
  <Routes>
    {adminRoutes}
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes>
);

export default AdminArea;
