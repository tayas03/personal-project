// 물건 그림: 사진이 있으면 사진, 없으면 아이콘(이모지)
// className에는 크기, 모서리, 배경, 글자 크기를 넘긴다.
export default function ProductThumb({
  photoUrl,
  emoji,
  className,
}: {
  photoUrl: string | null
  emoji: string
  className: string
}) {
  return (
    <span
      className={`flex shrink-0 items-center justify-center overflow-hidden ${className}`}
      aria-hidden="true"
    >
      {photoUrl ? (
        // 임시 주소(signed URL)나 미리보기 주소라서 next/image 최적화 대신 img를 쓴다
        // eslint-disable-next-line @next/next/no-img-element
        <img src={photoUrl} alt="" className="h-full w-full object-cover" />
      ) : (
        emoji
      )}
    </span>
  )
}
