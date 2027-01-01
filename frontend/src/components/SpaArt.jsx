import React from 'react';

export function Brand() {
  return <h1 className="spa-brand">
    <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
      {[8,15,22].map(y => <path key={y} d={`M2 ${y}c5-8 14 8 28 0`} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/>)}
    </svg>
    Spa Control
  </h1>;
}

export function Lake() {
  return <svg className="lake" aria-hidden="true" viewBox="0 0 400 175" preserveAspectRatio="xMaxYMid slice">
    <defs>
      <linearGradient id="sky" x2=".85" y2=".3">
        <stop stopColor="#b3f3de"/><stop offset=".65" stopColor="#aceaDE"/><stop offset="1" stopColor="#ffe3b9"/>
      </linearGradient>
      <linearGradient id="fade">
        <stop offset=".27" stopColor="#b3f3de"/><stop offset=".75" stopColor="#b3f3de" stopOpacity="0"/>
      </linearGradient>
      <linearGradient id="water" x2="0" y2="1">
        <stop stopColor="#93dbc9"/><stop offset="1" stopColor="#249e96"/>
      </linearGradient>
    </defs>
    <rect width="400" height="175" fill="url(#sky)"/>
    <circle cx="305" cy="64" r="43" fill="#fff7ce" opacity=".4"/>
    <circle cx="305" cy="64" r="34" fill="#ffad70"/>
    <path fill="#84c8b8" d="M120 98L230 51 252 59 267 56 309 83 347 54 400 66V120H120Z"/>
    <path fill="#4ca99d" d="M153 78L194 67 226 72 258 86 279 88 300 102H153Z"/>
    <path fill="#298883" d="M262 106Q310 89 329 74L350 72 400 39V110Z"/>
    <path fill="#125c60" d="M300 106L349 92 400 68V110Z"/>
    {Array.from({length:24},(_,i) => <path key={i} fill="#125c60"
      transform={`translate(${332+i*3} ${100-i}) scale(${.25+(i*7%9)/15+i/45})`}
      d="M0-42L-5-23H-3L-7-13H-4L-10 0H10L4-13H7L3-23H5Z"/>)}
    <rect y="105" width="400" height="70" fill="url(#water)"/>
    {[45,65,31,52,24,35,13,26,9].map((w,i) => <rect key={i} x={305-w/2+Math.sin(i*3)*12} y={106+i*5} width={w} height="2" rx="1" fill="#fff0b4"/>)}
    <path fill="none" stroke="#e0fff3" opacity=".5" d="M185 116h69m80 2h48m-149 13h44m43 6h53m-190 15h108m10 8h56"/>
    <path fill="#13676b" d="M240 175Q304 168 347 147T400 130V175Z"/>
    <path fill="#0c464c" d="M310 175L400 146V175Z"/>
    <rect width="400" height="175" fill="url(#fade)"/>
  </svg>;
}
