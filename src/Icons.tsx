import type { ReactNode } from 'react'

const shapes: Record<string, ReactNode> = {
  pin: <><path d="M20 10c0 5-8 11-8 11s-8-6-8-11a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  box: <><path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4m-9 4v10M7.5 5l9 4"/><path d="M8 14l-2-.9"/></>,
  bowl: <><path d="M3 12h18a7 7 0 0 1-7 7h-4a7 7 0 0 1-7-7Zm5 10h8M7 8c0-1.4 1.5-1.6 1.5-3M11 8c0-1.4 1.5-1.6 1.5-3M15 8c0-1.4 1.5-1.6 1.5-3"/></>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  arrow: <path d="M4 12h15m-6-6 6 6-6 6"/>,
  back: <path d="M20 12H5m6-6-6 6 6 6"/>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  check: <path d="m5 12 4 4L19 6"/>,
  copy: <><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h2"/></>,
}

export function Icon({ name }: { name: keyof typeof shapes }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>
}

export function Crescent() {
  return <svg aria-hidden="true" viewBox="0 0 28 28" fill="none">
    <path d="M17.7 21.6A9 9 0 0 1 10 7a9.3 9.3 0 1 0 12.1 12.9 9 9 0 0 1-4.4 1.7Z" fill="currentColor"/>
    <path d="M20 5.2v6.2m-3.1-3.1h6.2" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round"/>
  </svg>
}

export function EveningMotif() {
  return <svg className="evening-motif" aria-hidden="true" viewBox="0 0 424 307" fill="none">
    <path d="M15 306H410M52 297h320M81 288h259" stroke="#654960" />
    <path d="M87 287V148c0-55 48-91 107-125 59 34 107 70 107 125v139" stroke="#6d4e65" />
    <path d="M102 287V150c0-48 41-84 92-113 51 29 92 65 92 113v137" fill="#312137" stroke="#8b6277" />
    <path d="M118 287V152c0-41 33-71 76-99 43 28 76 58 76 99v135" stroke="#684c66" strokeDasharray="2 5" />
    <circle cx="194" cy="175" r="60" stroke="#654960" />
    <circle cx="194" cy="175" r="71" stroke="#654960" strokeDasharray="1 5" />
    <path d="M209 208c-26-5-43-30-37-56a48 48 0 0 1 14-24c-25 3-44 24-44 50a50 50 0 0 0 88 33 48 48 0 0 1-21-3Z" fill="#f5cf88"/>
    <path d="M211 138v20m-10-10h20m-17-7 14 14m0-14-14 14" stroke="#f5cf88" strokeLinecap="round" />
    <path d="M234 172v8m-4-4h8M165 236v8m-4-4h8M60 118v16m-8-8h16M370 195v14m-7-7h14M49 242v9m-4.5-4.5h9" stroke="#bb8b78" strokeLinecap="round"/>
    <circle cx="134" cy="104" r="2" fill="#d7a779"/><circle cx="250" cy="108" r="1.8" fill="#d7a779"/>
    <circle cx="50" cy="185" r="1.5" fill="#bb8b78"/><circle cx="377" cy="61" r="1.7" fill="#bb8b78"/>
    <path d="M332 23v64m0 43v15" stroke="#a97c74" />
    <path d="M325 89a7 7 0 1 1 14 0v4h-14v-4Zm-11 14 18-10 18 10-4 5h-28l-4-5Z" fill="#4c3447" stroke="#c2937a"/>
    <path d="M318 108h28l-3 26h-22l-3-26Z" fill="#f5cf88" stroke="#ce9c77"/>
    <path d="M323 134h18l-3 5h-12l-3-5Zm4-26 1 26m9-26-1 26" stroke="#a16d62"/>
    <path d="M332 145v5" stroke="#c2937a" strokeLinecap="round"/>
  </svg>
}
