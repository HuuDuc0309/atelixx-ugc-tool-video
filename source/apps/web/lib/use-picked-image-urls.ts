'use client';

// Blob URLs for files the customer picked; all revoked when the owner component unmounts.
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
