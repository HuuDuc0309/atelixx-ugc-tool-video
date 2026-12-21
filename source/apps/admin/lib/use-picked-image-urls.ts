'use client';

// Blob URLs for files picked in the debug form; all revoked when the owner component unmounts
// (copy of the customer app's hook — admin and web do not import each other).
import { useEffect, useRef } from 'react';

export function usePickedImageUrls(): (file: File) => string {
  const urls = useRef<Set<string>>(new Set());
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    },
    [],
  );
  return (file: File) => {
    const url = URL.createObjectURL(file);
    urls.current.add(url);
    return url;
  };
}
