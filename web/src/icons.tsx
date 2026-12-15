const paths = {
  brand: 'M12 2.8 21 7.5v9L12 21.2 3 16.5v-9L12 2.8Zm0 9L3.2 7.2m8.8 4.6 8.8-4.6M12 12v9.2M7.5 5.2l9 4.7',
  catalogue: 'M3 5h8v6H3zM13 5h8v6h-8zM3 13h8v6H3zM13 13h8v6h-8z',
  loans: 'M4 8h15m-4-4 4 4-4 4m5 4H5m4-4-4 4 4 4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8-7.9a4 4 0 0 1 0 7.8',
  audit: 'M5 3h14v18H5zM8 7h8m-8 5h8m-8 5h5',
  logout: 'M10 17l5-5-5-5m5 5H3m14-8h4v16h-4',
  plus: 'M12 5v14M5 12h14',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 4.5 4.5',
  package: 'M12 3 21 8v8l-9 5-9-5V8l9-5Zm0 9L3 8m9 4 9-4m-9 4v9',
  check: 'm5 12 4 4L19 6',
  stock: 'M6 4h12l3 5v11H3V9l3-5Zm-3 5h18m-12 5h6',
  chevron: 'm7 10 5 5 5-5',
  close: 'm6 6 12 12M18 6 6 18',
  edit: 'm12 7 5 5M4 20l5-1L21 7l-4-4L5 15l-1 5Z',
  delete: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-14v5l3 2',
  return: 'm8 7-5 5 5 5m-5-5h12a5 5 0 1 1 0 10',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-10v5m0-8h.01',
} as const

export type IconName = keyof typeof paths

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}
