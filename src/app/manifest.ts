import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'RefillMe',
    short_name: 'RefillMe',
    description: '생필품이 떨어지기 전에 다시 살 때를 알려드려요',
    start_url: '/dashboard',
    display: 'standalone',
    background_color: '#eef3f1',
    theme_color: '#2f7f86',
    lang: 'ko',
    icons: [
      { src: '/icons/192', sizes: '192x192', type: 'image/png' },
      { src: '/icons/512', sizes: '512x512', type: 'image/png' },
    ],
  }
}