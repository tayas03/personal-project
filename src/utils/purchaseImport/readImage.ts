// 사진(영수증, 주문 내역 캡처)에서 글자를 읽는다.
// - 브라우저 안에서 무료 글자 인식(Tesseract.js, 한국어+영어)으로 읽는다. 사진은 서버에 올리지 않는다.
// - 처음 쓸 때 글자 인식 프로그램과 한국어 데이터를 인터넷(jsDelivr)에서 내려받는다. 사진이 아니라 프로그램만 받는다.
// - 나중에 AI로 읽기로 바꾸려면 이 파일의 readImageText만 바꾸면 된다(돌려주는 값은 읽은 글자 그대로).

const MAX_SIDE = 2400 // 너무 큰 사진은 줄여서 읽는 시간을 줄임

export type ReadProgress = { stage: 'loading' | 'reading'; percent: number }

// 사진을 회색조 canvas로 바꾼다. 브라우저가 그릴 때 사진 방향(EXIF)을 맞춰 준다.
async function prepareImage(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()

    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas를 쓸 수 없어요')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

    // 회색조로 바꾸면 영수증 글자를 조금 더 잘 읽는다
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const px = data.data
    for (let i = 0; i < px.length; i += 4) {
      const gray = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
      px[i] = px[i + 1] = px[i + 2] = gray
    }
    ctx.putImageData(data, 0, 0)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 글자 인식이 낱말마다 주는 확신 점수(0~100)가 이보다 낮으면 뺀다.
// 상품 사진 속 글자(예: 캔에 적힌 PEPSI), 아이콘, 배지를 잘못 읽은 조각은 대부분 점수가 낮다.
const MIN_WORD_CONFIDENCE = 45

type Blocks = { paragraphs: { lines: { words: { text: string; confidence: number }[] }[] }[] }[]

// 확신 점수가 낮은 낱말을 빼고 줄 단위 글자로 다시 만든다. 결과가 없으면 null.
function textWithoutUnsureWords(blocks: Blocks | null) {
  if (!blocks) return null
  const lines: string[] = []
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const words = line.words.filter((w) => w.confidence >= MIN_WORD_CONFIDENCE).map((w) => w.text)
        if (words.length > 0) lines.push(words.join(' '))
      }
    }
  }
  return lines.length > 0 ? lines.join('\n') : null
}

export async function readImageText(file: File, onProgress?: (p: ReadProgress) => void) {
  const image = await prepareImage(file)

  // 글자 인식 프로그램은 필요할 때만 불러옴 (처음 화면이 무거워지지 않게)
  const { createWorker } = await import('tesseract.js')
  const worker = await createWorker(['kor', 'eng'], 1, {
    logger: (m) => {
      if (m.status === 'recognizing text') {
        onProgress?.({ stage: 'reading', percent: Math.round(m.progress * 100) })
      } else {
        onProgress?.({ stage: 'loading', percent: Math.round(m.progress * 100) })
      }
    },
  })

  try {
    const { data } = await worker.recognize(image, {}, { text: true, blocks: true })
    return textWithoutUnsureWords(data.blocks) ?? data.text
  } finally {
    await worker.terminate()
  }
}
