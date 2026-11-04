// 물건 사진: 줄이기, 올리기, 지우기, 보기용 임시 주소 만들기
// 사진은 Supabase Storage의 비공개 버킷에 '사용자ID/파일이름.jpg'로 저장한다.
// 버킷 보안 규칙이 첫 폴더 이름과 로그인한 사용자 ID가 같은지 확인하므로, 경로 규칙을 바꾸면 안 된다.

import type { SupabaseClient } from '@supabase/supabase-js'

export const PHOTO_BUCKET = 'product-photos'

const MAX_SIDE = 800 // 긴 쪽 최대 픽셀
const JPEG_QUALITY = 0.8
const SIGNED_URL_SECONDS = 60 * 60 // 보기용 주소 유효 시간 (1시간)

// 휴대폰 사진을 긴 쪽 800px 이하 JPEG로 줄인다.
// 다시 그려서 저장하므로 촬영 위치 같은 사진 속 정보(EXIF)도 함께 빠진다.
export async function resizeImage(file: File): Promise<Blob> {
  const sourceUrl = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = sourceUrl
    await img.decode() // 브라우저가 열 수 없는 형식이면 여기서 실패

    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const width = Math.round(img.naturalWidth * scale)
    const height = Math.round(img.naturalHeight * scale)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas를 쓸 수 없어요')

    ctx.fillStyle = '#ffffff' // 투명한 PNG가 JPEG에서 검게 나오지 않도록 흰 바탕
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    )
    if (!blob) throw new Error('사진을 변환하지 못했어요')
    return blob
  } finally {
    URL.revokeObjectURL(sourceUrl)
  }
}

// 사진을 올리고 저장 경로를 돌려준다. 매번 새 이름이라 덮어쓰기는 하지 않는다.
export async function uploadProductPhoto(
  supabase: SupabaseClient,
  userId: string,
  photo: Blob
) {
  const path = `${userId}/${crypto.randomUUID()}.jpg`
  const { error } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, photo, { contentType: 'image/jpeg', upsert: false })
  return { path: error ? null : path, error }
}

// 사진 파일 지우기. 실패해도 화면 동작에는 지장이 없어서, 결과만 돌려준다.
export async function removeProductPhoto(supabase: SupabaseClient, path: string) {
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([path])
  return { error }
}

// 저장 경로 여러 개 → { 경로: 보기용 임시 주소 }
export async function getPhotoUrls(supabase: SupabaseClient, paths: string[]) {
  const urls: Record<string, string> = {}
  if (paths.length === 0) return urls

  const { data } = await supabase.storage
    .from(PHOTO_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_SECONDS)
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) urls[item.path] = item.signedUrl
  }
  return urls
}
