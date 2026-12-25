import React from 'react';
import Container from './ui/Container';
import Skeleton from './ui/Skeleton';

/**
 * Loading state of a screen. "text" is the plain line used while a screen reads its data;
 * "skeleton" draws the outline of a page (title and three cards) and says the text only to
 * screen readers. Both are one role="status" element: index.css hides the footer while that
 * element is the only child of <main>.
 */
const PageStatus: React.FC<{ text?: string; variant?: 'text' | 'skeleton' }> = ({ text = 'Carregando…', variant = 'text' }) =>
  variant === 'skeleton' ? (
    <div role="status">
      <span className="sr-only">{text}</span>
      <Container className="space-y-4">
        <Skeleton className="h-8 w-1/2" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </Container>
    </div>
  ) : (
    <div role="status" className="py-24 text-center text-base text-gray-600">{text}</div>
  );

export default PageStatus;
