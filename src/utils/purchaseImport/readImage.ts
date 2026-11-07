// 사진(영수증, 주문 내역 캡처)에서 글자를 읽는다.
// - 브라우저 안에서 무료 글자 인식(Tesseract.js, 한국어+영어)으로 읽는다. 사진은 서버에 올리지 않는다.
// - 처음 쓸 때 글자 인식 프로그램과 한국어 데이터를 인터넷(jsDelivr)에서 내려받는다. 사진이 아니라 프로그램만 받는다.
// - 나중에 AI로 읽기로 바꾸려면 이 파일의 readImageText만 바꾸면 된다(돌려주는 값: 읽은 글자 + 줄 조각 함수, 조각이 없으면 null을 돌려주면 됨).

const MAX_SIDE = 2400 // 너무 큰 사진은 줄여서 읽는 시간을 줄임

export type ReadProgress = { stage: 'loading' | 'reading'; percent: number }

// 사진에서 읽을 부분. 사진 전체 너비·높이에 대한 비율(0~1)이다. 없으면 사진 전체를 읽는다.
export type ReadArea = { x: number; y: number; w: number; h: number }

// 밝은 곳과 어두운 곳의 차이가 이보다 작으면 흐릿한 사진으로 보고 대비를 높인다 (0~255)
// 화면 캡처처럼 이미 깨끗한 사진은 손대면 오히려 덜 정확해서, 흐릿할 때만 한다.
const DULL_RANGE = 170

// 회색조 값(0~255) 중 아래·위 1%를 뺀 범위를 0~255로 늘린다. 흐릿한 사진이 아니면 그대로 둔다.
function stretchContrastIfDull(px: Uint8ClampedArray) {
  const histogram = new Array<number>(256).fill(0)
  for (let i = 0; i < px.length; i += 4) histogram[px[i]]++
  const total = px.length / 4
  const percentile = (p: number) => {
    let sum = 0
    for (let v = 0; v < 256; v++) {
      sum += histogram[v]
      if (sum >= total * p) return v
    }
    return 255
  }
  const low = percentile(0.01)
  const high = percentile(0.99)
  if (high - low >= DULL_RANGE || high <= low) return

  for (let i = 0; i < px.length; i += 4) {
    const v = Math.min(255, Math.max(0, ((px[i] - low) * 255) / (high - low)))
    px[i] = px[i + 1] = px[i + 2] = v
  }
}

// 사진(고른 부분만)을 회색조 canvas로 바꾼다. 브라우저가 그릴 때 사진 방향(EXIF)을 맞춰 준다.
async function prepareImage(file: File, area?: ReadArea) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()

    const a = area ?? { x: 0, y: 0, w: 1, h: 1 }
    const sx = Math.round(a.x * img.naturalWidth)
    const sy = Math.round(a.y * img.naturalHeight)
    const sw = Math.max(1, Math.round(a.w * img.naturalWidth))
    const sh = Math.max(1, Math.round(a.h * img.naturalHeight))

    const scale = Math.min(1, MAX_SIDE / Math.max(sw, sh))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(sw * scale)
    canvas.height = Math.round(sh * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas를 쓸 수 없어요')
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)

    // 회색조로 바꾸면 영수증 글자를 조금 더 잘 읽는다
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const px = data.data
    for (let i = 0; i < px.length; i += 4) {
      const gray = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]
      px[i] = px[i + 1] = px[i + 2] = gray
    }
    stretchContrastIfDull(px)
    ctx.putImageData(data, 0, 0)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// 글자 인식이 낱말마다 주는 확신 점수(0~100)가 이보다 낮으면 뺀다.
// 상품 사진 속 글자(예: 캔에 적힌 PEPSI), 아이콘, 배지를 잘못 읽은 조각은 대부분 점수가 낮다.
const MIN_WORD_CONFIDENCE = 45

type Box = { x0: number; y0: number; x1: number; y1: number }
type Blocks = {
  paragraphs: { lines: { words: { text: string; confidence: number; bbox: Box }[] }[] }[]
}[]

// 확신 점수가 낮은 낱말을 빼고 줄 단위 글자로 다시 만든다.
// 줄마다 남은 낱말들이 사진에서 차지하는 영역(box)도 함께 돌려준다. 결과가 없으면 null.
function linesWithoutUnsureWords(blocks: Blocks | null) {
  if (!blocks) return null
  const lines: { text: string; box: Box }[] = []
  for (const block of blocks) {
    for (const paragraph of block.paragraphs) {
      for (const line of paragraph.lines) {
        const words = line.words.filter((w) => w.confidence >= MIN_WORD_CONFIDENCE)
        if (words.length === 0) continue
        lines.push({
          text: words.map((w) => w.text).join(' '),
          box: {
            x0: Math.min(...words.map((w) => w.bbox.x0)),
            y0: Math.min(...words.map((w) => w.bbox.y0)),
            x1: Math.max(...words.map((w) => w.bbox.x1)),
            y1: Math.max(...words.map((w) => w.bbox.y1)),
          },
        })
      }
    }
  }
  return lines.length > 0 ? lines : null
}

// 사진에서 한 줄 부분만 잘라 작은 이미지 주소(data URL)로 만든다. 브라우저 메모리에만 있고 저장하지 않는다.
function cropBox(canvas: HTMLCanvasElement, box: Box) {
  const pad = 6
  const x = Math.max(0, box.x0 - pad)
  const y = Math.max(0, box.y0 - pad)
  const w = Math.min(canvas.width, box.x1 + pad) - x
  const h = Math.min(canvas.height, box.y1 + pad) - y
  if (w <= 0 || h <= 0) return null

  const piece = document.createElement('canvas')
  piece.width = w
  piece.height = h
  const ctx = piece.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(canvas, x, y, w, h, 0, 0, w, h)
  return piece.toDataURL('image/jpeg', 0.8)
}

export type ReadResult = {
  text: string // 읽은 글자 (줄바꿈으로 구분)
  cropLine: (lineIndex: number) => string | null // n번째 줄의 원본 사진 조각
}

export async function readImageText(
  file: File,
  onProgress?: (p: ReadProgress) => void,
  area?: ReadArea
): Promise<ReadResult> {
  const image = await prepareImage(file, area)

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
    const lines = linesWithoutUnsureWords(data.blocks)
    if (!lines) return { text: data.text, cropLine: () => null }
    return {
      text: lines.map((l) => l.text).join('\n'),
      cropLine: (i) => (lines[i] ? cropBox(image, lines[i].box) : null),
    }
  } finally {
    await worker.terminate()
  }
}
