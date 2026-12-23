import React from 'react';
import { previsao as t } from '../../copy/trabalho/previsao';
import { dayInWords } from '../../lib/dayInWords';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { getReviewDueDate } from '../../services/providers';
import type { ProviderStatus } from '../../services/types';

/**
 * By when the registration should be answered (plan QT-05). It only adds a line: outside the review, while something
 * waits for the person, or when the date cannot be read, nothing is shown. `version` changes when it must be read again.
 */
const ReviewForecast: React.FC<{ providerId: string; status: ProviderStatus; version?: string; className?: string }> = ({
  providerId,
  status,
  version = '',
  className = 'text-sm text-gray-700 mt-1',
}) => {
  const inReview = status === 'pending_review';
  const due = useAsync(() => (inReview ? getReviewDueDate(providerId) : Promise.resolve(null)), `${providerId}:${status}:${version}`).data;
  if (!inReview || !due) return null;
  return <p className={className}>{due < todayInSaoPaulo() ? t.passou : t.ate(dayInWords(due))}</p>;
};

export default ReviewForecast;
