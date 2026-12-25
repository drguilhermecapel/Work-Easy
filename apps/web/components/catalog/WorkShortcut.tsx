import React from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { home } from '../../copy/cliente/home';
import LargeChoice from '../ui/LargeChoice';

/** The door of who wants to work, the same on the Home and in a search for a job ("emprego", "sou diarista"). */
const WorkShortcut: React.FC = () => {
  const { provider } = useAuth();
  // Who already signed up to work goes on from there, not through the door again
  return <LargeChoice to={provider ? '/pro' : '/para-profissionais'} icon={<BriefcaseBusiness size={24} />} label={home.work} />;
};

export default WorkShortcut;
