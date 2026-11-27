import { useState, useEffect } from 'react';
import Spline from '@splinetool/react-spline';

export default function SplineComponent() {
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const timeout = setTimeout(() => {
      if (isLoading) {
        setHasError(true);
        setIsLoading(false);
      }
    }, 10000);

    return () => clearTimeout(timeout);
  }, [isLoading]);

  const handleLoad = () => {
    setIsLoading(false);
    setHasError(false);
  };

  const handleError = () => {
    setHasError(true);
    setIsLoading(false);
  };

  if (hasError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-primary">
        <div className="text-center">
                    <h1 className="font-montserrat text-4xl font-bold tracking-[-0.02em] text-white mb-3">Rehearse the interview before it counts.</h1>
          <p className="text-calm text-base">Three spoken rounds grounded in your own resume, with an evidence-based report.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full relative">
      {isLoading && (
        <div className="absolute inset-0 flex items-center justify-center bg-primary">
          <div className="text-center">
            <div className="animate-spin w-6 h-6 border-2 border-white/60 border-t-transparent rounded-full mx-auto mb-3"></div>
            <p className="text-calm-faint text-sm">Loading…</p>
          </div>
        </div>
      )}
      <Spline 
        scene="https://prod.spline.design/2uDZKvh6fpchgFIb/scene.splinecode"
        onLoad={handleLoad}
        onError={handleError}
        style={{ width: '100%', height: '100%' }}
      />
    </div>
  );
}
