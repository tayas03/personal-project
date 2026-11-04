'use client'

import { useEffect, useState } from 'react'

// 아직 올리지 않은 사진(Blob)을 화면에 미리 보여줄 임시 주소. 사진이 바뀌거나 화면을 떠나면 주소를 정리한다.
export function useObjectUrl(blob: Blob | null) {
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!blob) {
      setUrl(null)
      return
    }
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  return url
}
