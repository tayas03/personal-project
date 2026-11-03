import { ImageResponse } from 'next/og'

// /icons/192, /icons/512, /icons/180 주소로 앱 아이콘 이미지를 만들어줌
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ size: string }> }
) {
  const { size } = await params
  const px = size === '512' ? 512 : size === '180' ? 180 : 192
  const u = px / 100 // 아이콘 크기에 맞춰 비율로 그리기

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#2f7f86',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    {/* 병뚜껑 */}
          <div
            style={{
              width: 18 * u,
              height: 6 * u,
              background: '#ffffff',
              borderRadius: 2 * u,
            }}
          />
          {/* 병목 */}
          <div
            style={{
              width: 10 * u,
              height: 5 * u,
              background: '#ffffff',
            }}
          />
          {/* 병 몸통 */}
          <div
            style={{
              marginTop: 2 * u,
              width: 36 * u,
              height: 46 * u,
              borderRadius: 9 * u,
              border: `${3 * u}px solid #ffffff`,
              padding: 3 * u,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
            }}
          >
            {/* 남은 양 */}
            <div
              style={{
                width: '100%',
                height: '55%',
                background: '#3aa58a',
                borderRadius: 5 * u,
              }}
            />
          </div>
        </div>
      </div>
    ),
    { width: px, height: px }
  )
}