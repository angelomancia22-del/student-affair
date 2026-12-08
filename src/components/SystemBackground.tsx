import { useState } from 'react';

export function SystemBackground() {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className="fixed inset-0 z-0 pointer-events-none overflow-hidden bg-slate-100"
      aria-hidden="true"
    >
      {!imgFailed && (
        <img
          src="/assets/aistudio/emc_2183647b.webp"
          alt=""
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-center select-none"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-slate-50/65 via-slate-50/75 to-slate-100/85 backdrop-blur-[1.5px]" />
    </div>
  );
}
