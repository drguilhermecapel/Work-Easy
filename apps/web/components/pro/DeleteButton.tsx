import React, { useState } from 'react';
import ErrorAlert from '../ErrorAlert';
import { ConfirmButton } from './ui';

/** "Apagar" at the end of a form, asked once more. When it fails the reason is said right there, not up in the form. */
const DeleteButton: React.FC<{ label: string; question: string; confirmLabel: string; onDelete: () => Promise<void> }> = ({ onDelete, ...words }) => {
  const [error, setError] = useState<unknown>(null);
  const remove = async () => {
    setError(null);
    try {
      await onDelete();
    } catch (err) {
      setError(err);
    }
  };
  return (
    <div className="space-y-3">
      <ConfirmButton {...words} onConfirm={remove} />
      <ErrorAlert error={error} />
    </div>
  );
};

export default DeleteButton;
