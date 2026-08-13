import React from "react";

export function Logo({ className = "w-8 h-8", textClassName = "text-xl" }: { className?: string, textClassName?: string }) {
  return (
    <div className="flex items-center gap-3">
      <svg 
        viewBox="0 0 24 24" 
        fill="none" 
        xmlns="http://www.w3.org/2000/svg" 
        className={className}
      >
        <rect width="24" height="24" rx="5.76" fill="#2563eb" />
        <path 
          d="M 6 8.5 Q 8 6 10.5 8.5 T 15 8.5 T 18.5 7" 
          stroke="#ffffff" 
          strokeWidth="2.2" 
          strokeLinecap="round" 
          strokeLinejoin="round" 
        />
        <path 
          d="M 6 13.5 Q 8 11 10.5 13.5 T 15 13.5" 
          stroke="#ffffff" 
          strokeOpacity="0.8"
          strokeWidth="2.2" 
          strokeLinecap="round" 
          strokeLinejoin="round" 
        />
        <path 
          d="M 6 18.5 Q 8 16 10.5 18.5" 
          stroke="#ffffff" 
          strokeOpacity="0.55"
          strokeWidth="2.2" 
          strokeLinecap="round" 
          strokeLinejoin="round" 
        />
      </svg>
      <span className={`font-semibold tracking-[-0.03em] text-[#141414] dark:text-white ${textClassName}`} style={{ fontFamily: '"Geist Sans", sans-serif' }}>
        Flow
      </span>
    </div>
  );
}
